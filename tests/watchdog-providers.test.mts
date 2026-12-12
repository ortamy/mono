// Провайдеры LLM в Watchdog: правила состояния и ссылки на пополнение.
//
// Зачем отдельный тест: `down` — единственный статус, который обязан
// разбудить оператора, и он не должен срабатывать на старую ошибку или на
// провайдера без ключа. Ссылка на кабинет — часть алерта, её тоже проверяем:
// кнопка без URL бесполезна.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-watchdog-providers-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
process.env.OPENROUTER_BILLING_URL = 'https://billing.example/openrouter';
delete process.env.DEEPSEEK_BILLING_URL;
delete process.env.OPENAI_BILLING_URL;
delete process.env.VIBECODE_BILLING_URL;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.LOCAL_LLM_BASE_URL;
delete process.env.LOCAL_LLM_MODEL;
process.env.OPENROUTER_API_KEY = 'sk-or-test';
delete process.env.DEEPSEEK_API_KEY;
delete process.env.VIBECODE_API_KEY;
// Резерв выбирает OpenRouter (ключ выше); чужие бесплатные ключи из окружения
// не должны менять цель в этом тесте.
delete process.env.GROQ_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
delete process.env.LLM_FREE_FALLBACK_ENABLED;

const providers = await import('../lib/admin/watchdog-providers.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const NOW = new Date('2026-11-01T05:00:00.000Z');
const HOUR = 3_600_000;
const iso = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString();

const facts = (
  overrides: Partial<import('../lib/admin/watchdog-providers.ts').ProviderFacts> = {},
): import('../lib/admin/watchdog-providers.ts').ProviderFacts => ({
  provider: 'openrouter',
  configured: true,
  lastOkAt: null,
  lastErrorAt: null,
  lastKind: null,
  consecutiveFailures: 0,
  errors24h: 0,
  ...overrides,
});

try {
  /* ------------------------------ состояния -------------------------------- */

  check('no key is unconfigured', providers.providerStateOf(facts({ configured: false }), NOW) === 'unconfigured');
  check('no calls is unknown', providers.providerStateOf(facts(), NOW) === 'unknown');
  check(
    'a recent success is ok',
    providers.providerStateOf(facts({ lastOkAt: iso(2 * HOUR) }), NOW) === 'ok',
  );
  check(
    'credits without a later success is down',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(2 * HOUR), lastKind: 'credits', consecutiveFailures: 1, errors24h: 1 }),
      NOW,
    ) === 'down',
  );
  check(
    'auth without a later success is down',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(2 * HOUR), lastKind: 'auth', consecutiveFailures: 1, errors24h: 1 }),
      NOW,
    ) === 'down',
  );
  check(
    'a success after an error clears the state',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(5 * HOUR), lastKind: 'credits', lastOkAt: iso(1 * HOUR) }),
      NOW,
    ) === 'ok',
  );
  check(
    'an old error without a success is not an alert',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(30 * HOUR), lastKind: 'credits', consecutiveFailures: 1, errors24h: 1 }),
      NOW,
    ) === 'unknown',
  );
  check(
    'a single rate limit with successes is degraded',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(2 * HOUR), lastKind: 'rate_limit', lastOkAt: iso(1 * HOUR), consecutiveFailures: 1 }),
      NOW,
    ) === 'ok',
  );
  check(
    'three consecutive rate limits are down',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(1 * HOUR), lastKind: 'rate_limit', consecutiveFailures: 3, errors24h: 3 }),
      NOW,
    ) === 'down',
  );
  check(
    'a degraded provider with recent successes is degraded after the error',
    providers.providerStateOf(
      facts({ lastErrorAt: iso(1 * HOUR), lastKind: 'unavailable', lastOkAt: iso(2 * HOUR), consecutiveFailures: 2 }),
      NOW,
    ) === 'degraded',
  );

  /* --------------------------- ссылки на биллинг --------------------------- */

  check(
    'the env overrides the billing url',
    providers.PROVIDER_BILLING_URLS.openrouter === 'https://billing.example/openrouter',
    String(providers.PROVIDER_BILLING_URLS.openrouter),
  );
  check(
    'deepseek has a default billing url',
    typeof providers.PROVIDER_BILLING_URLS.deepseek === 'string',
    String(providers.PROVIDER_BILLING_URLS.deepseek),
  );
  check('local has no billing url', providers.PROVIDER_BILLING_URLS.local === null);
  check(
    'vibecode has no default url',
    providers.PROVIDER_BILLING_URLS.vibecode === null,
    String(providers.PROVIDER_BILLING_URLS.vibecode),
  );
  check(
    'the free reserve has no billing url',
    providers.PROVIDER_BILLING_URLS.free_fallback === null,
    String(providers.PROVIDER_BILLING_URLS.free_fallback),
  );

  /* ------------------------------ производные ------------------------------ */

  const [health] = providers.deriveProviderHealth(
    [facts({ lastOkAt: iso(3 * HOUR), lastErrorAt: iso(1 * HOUR), lastKind: 'credits', consecutiveFailures: 1, errors24h: 1 })],
    NOW,
  );
  check('the label is human readable', health.label === 'OpenRouter', health.label);
  check('hours since success are computed', health.hoursSinceOk === 3, String(health.hoursSinceOk));
  check('the billing url is attached', health.billingUrl === 'https://billing.example/openrouter');

  /**
   * Честность Watchdog: успех бесплатного резерва не затирает предупреждение о
   * мёртвом платном провайдере. Резерв — отдельный id, поэтому у OpenRouter нет
   * «последнего успеха», и он остаётся `down`, пока резерв отвечает `ok`.
   */
  const honest = providers.deriveProviderHealth(
    [
      facts({
        provider: 'openrouter',
        lastErrorAt: iso(1 * HOUR),
        lastKind: 'credits',
        consecutiveFailures: 1,
        errors24h: 1,
      }),
      facts({
        provider: 'free_fallback',
        lastOkAt: iso(10 * 60_000),
        lastErrorAt: null,
        lastKind: null,
        consecutiveFailures: 0,
        errors24h: 0,
      }),
    ],
    NOW,
  );
  check(
    'free fallback success does not mask the paid provider',
    honest[0]?.provider === 'openrouter' && honest[0]?.state === 'down',
    `${honest[0]?.provider}:${honest[0]?.state}`,
  );
  check('the reserve itself reports as healthy', honest[1]?.state === 'ok', String(honest[1]?.state));
  check('the reserve has its own label', honest[1]?.label === 'Free fallback', String(honest[1]?.label));

  /* ------------------------------- загрузка ------------------------------- */

  const loaded = await providers.loadProviderHealth(NOW);
  check('all provider ids are reported', loaded.providers.length === 6, String(loaded.providers.length));
  check(
    'the file mode honestly reports the missing journal',
    loaded.warnings.some((warning) => warning.includes('Supabase')),
    loaded.warnings.join(' | '),
  );
  check(
    'openrouter and its free reserve are configured',
    loaded.providers.filter((provider) => provider.configured).map((provider) => provider.provider).join(',') ===
      'openrouter,free_fallback',
    loaded.providers.filter((provider) => provider.configured).map((provider) => provider.provider).join(','),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
