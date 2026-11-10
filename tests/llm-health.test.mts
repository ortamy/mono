// Здоровье провайдеров: паузы, восстановление и порядок ступеней.
//
// Зачем отдельный тест: cooldown — единственное место, которое решает «не
// тратить 60 секунд на мёртвого провайдера». Ошибка здесь либо оставляет
// систему без резерва (все в паузе), либо возвращает прежнее поведение
// незаметно. Время передаём явно: тест не спит и не зависит от часов.
import { readFileSync } from 'node:fs';

const health = await import('../lib/llm/health.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const savedEnv = { ...process.env };
const restoreEnv = () => {
  for (const key of Object.keys(process.env)) {
    if (!(key in savedEnv)) delete process.env[key];
  }
  Object.assign(process.env, savedEnv);
};

const SEC = 1000;
const HOUR = 3600 * SEC;

try {
  health.resetProviderHealth();

  /* ------------------------------ паузы ----------------------------------- */

  const now = 1_000_000;
  health.recordProviderFailure('openrouter', 'credits', now);
  check(
    'credits cools for 45 minutes',
    health.providerCooldownUntil('openrouter') === now + 45 * 60 * SEC,
    String(health.providerCooldownUntil('openrouter') - now),
  );
  check('a cooling provider is skipped', health.isProviderCooling('openrouter', now + SEC));
  check(
    'a provider returns after the pause',
    !health.isProviderCooling('openrouter', now + 45 * 60 * SEC + 1),
  );
  check(
    'the snapshot reports the remaining seconds',
    health.healthSnapshot(now + 60 * SEC).find((entry) => entry.provider === 'openrouter')
      ?.cooldownSecondsLeft === 44 * 60,
  );

  health.resetProviderHealth();
  health.recordProviderFailure('deepseek', 'auth', now);
  check(
    'auth cools for a day: a key needs a human',
    health.providerCooldownUntil('deepseek') === now + 24 * HOUR,
  );

  health.resetProviderHealth();
  health.recordProviderFailure('openrouter', 'rate_limit', now);
  check(
    'a single rate limit cools for a minute',
    health.providerCooldownUntil('openrouter') === now + 60 * SEC,
  );
  health.recordProviderFailure('openrouter', 'rate_limit', now);
  check(
    'a second rate limit doubles the pause',
    health.providerCooldownUntil('openrouter') === now + 120 * SEC,
  );
  for (let index = 0; index < 4; index += 1) {
    health.recordProviderFailure('openrouter', 'rate_limit', now);
  }
  check(
    'the rate limit pause is capped at ten minutes',
    health.providerCooldownUntil('openrouter') === now + 10 * 60 * SEC,
    String((health.providerCooldownUntil('openrouter') - now) / SEC),
  );

  health.resetProviderHealth();
  health.recordProviderFailure('local', 'unavailable', now);
  check(
    'unavailable starts at two minutes',
    health.providerCooldownUntil('local') === now + 2 * 60 * SEC,
  );
  health.recordProviderFailure('local', 'unavailable', now);
  check(
    'unavailable grows exponentially',
    health.providerCooldownUntil('local') === now + 4 * 60 * SEC,
  );

  health.resetProviderHealth();
  health.recordProviderFailure('vibecode', 'bad_response', now);
  check('a bad response does not cool the provider between calls', health.providerCooldownUntil('vibecode') === 0);

  /* ------------------------------ env ------------------------------------- */

  process.env.LLM_COOLDOWN_CREDITS_SECONDS = '10';
  health.resetProviderHealth();
  health.recordProviderFailure('openrouter', 'credits', now);
  check(
    'the env overrides the credits pause',
    health.providerCooldownUntil('openrouter') === now + 10 * SEC,
  );
  process.env.LLM_COOLDOWN_CREDITS_SECONDS = '0';
  health.resetProviderHealth();
  health.recordProviderFailure('openrouter', 'credits', now);
  check('zero disables the pause', health.providerCooldownUntil('openrouter') === 0);
  delete process.env.LLM_COOLDOWN_CREDITS_SECONDS;

  /* --------------------------- восстановление ------------------------------ */

  health.resetProviderHealth();
  health.recordProviderFailure('openrouter', 'unavailable', now);
  check(
    'the first success after a streak is a recovery',
    health.recordProviderSuccess('openrouter', now + SEC).recovered === true,
  );
  check('a success clears the pause', !health.isProviderCooling('openrouter', now + 2 * SEC));
  check(
    'the streak is reset after a success',
    health.recordProviderSuccess('openrouter', now + 2 * SEC).recovered === false,
  );
  health.resetProviderHealth();
  check(
    'a success without failures is not a recovery',
    health.recordProviderSuccess('openrouter', now).recovered === false,
  );

  /* ---------------------------- отключение --------------------------------- */

  process.env.LLM_HEALTH_ROUTING = '0';
  health.resetProviderHealth();
  health.recordProviderFailure('openrouter', 'credits', now);
  check('routing off ignores the pause', !health.isProviderCooling('openrouter', now + SEC));
  delete process.env.LLM_HEALTH_ROUTING;

  /* ---------------------------- порядок ------------------------------------ */

  health.resetProviderHealth();
  health.recordProviderFailure('deepseek', 'credits', now);
  const attempts = [
    { provider: 'openrouter' as const },
    { provider: 'deepseek' as const },
    { provider: 'vibecode' as const },
  ];
  const ordered = health.prioritizeAttempts(attempts, now + SEC);
  check(
    'cooling providers are skipped',
    ordered.attempts.map((entry) => entry.provider).join(',') === 'openrouter,vibecode',
    ordered.attempts.map((entry) => entry.provider).join(','),
  );
  check('the skipped provider is reported', ordered.skipped.join(',') === 'deepseek');

  // Все остывают — оставляем одного, с самым ранним концом паузы.
  health.recordProviderFailure('openrouter', 'credits', now);
  health.recordProviderFailure('vibecode', 'credits', now);
  health.recordProviderFailure('deepseek', 'credits', now + 60 * SEC);
  const allCooling = health.prioritizeAttempts(attempts, now + 2 * SEC);
  check('a last resort is always attempted', allCooling.attempts.length === 1, String(allCooling.attempts.length));
  check(
    'the last resort is the earliest to recover',
    allCooling.attempts[0]?.provider === 'openrouter',
    allCooling.attempts[0]?.provider,
  );
  check('the last resort is marked', allCooling.lastResort === true);

  /* ------------------------------ сброс ----------------------------------- */

  health.resetProviderHealth();
  check('reset clears every provider', health.healthSnapshot().length === 0);

  /* ---------------------------- подключение -------------------------------- */

  check(
    'the ladder uses the health router',
    readFileSync(new URL('../lib/agents/llm.ts', import.meta.url), 'utf8').includes('prioritizeAttempts'),
  );
  check(
    'the routing can be disabled from env',
    readFileSync(new URL('../lib/llm/health.ts', import.meta.url), 'utf8').includes('LLM_HEALTH_ROUTING'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
} finally {
  restoreEnv();
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
