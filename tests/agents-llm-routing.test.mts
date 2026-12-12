// Умная маршрутизация: пропуск остывающих провайдеров, retry и восстановление.
//
// Зачем отдельный тест: это поведение, которое экономит 60 секунд таймаута и
// не даёт Лестнице падать с «ни один ключ не настроен», когда ключи есть.
// Сети нет: `fetch` подменён, Supabase выключен, трейс — во временный JSONL.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-llm-routing-'));
process.env.MONO_AGENT_TRACE_STORE = join(dir, 'traces.jsonl');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.LOCAL_LLM_BASE_URL;
delete process.env.LOCAL_LLM_MODEL;
process.env.OPENROUTER_API_KEY = 'sk-or-test';
process.env.DEEPSEEK_API_KEY = 'sk-ds-test';
delete process.env.VIBECODE_API_KEY;
// Тест про маршрутизацию по здоровью провайдеров: бесплатный резерв выключен,
// чтобы «остывание всех» проверяло последнюю платную ступень, а не резерв.
process.env.LLM_FREE_FALLBACK_ENABLED = '0';
process.env.LLM_RETRY_BACKOFF_MS = '5';
process.env.LLM_RETRY_MAX = '1';
process.env.LLM_COOLDOWN_CREDITS_SECONDS = '60';

const llm = await import('../lib/agents/llm.ts');
const health = await import('../lib/llm/health.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const realFetch = globalThis.fetch;

function json(status: number, content: string | null): Response {
  const body =
    content === null
      ? JSON.stringify({ error: { message: 'no balance' } })
      : JSON.stringify({ choices: [{ message: { content } }] });
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

/** Каждый хост отвечает своей очередью ответов; выход за очередь — 500. */
function stubFetch(
  table: Record<string, Array<Response>>,
  calls: string[] = [],
): string[] {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push(url);
    const host = Object.keys(table).find((key) => url.includes(key));
    const queue = host ? table[host] : undefined;
    const response = queue?.shift();
    if (!response) throw new Error(`unexpected fetch: ${url}`);
    return response;
  }) as typeof fetch;
  return calls;
}

try {
  /* --------------------- 402 у OpenRouter → DeepSeek ----------------------- */

  health.resetProviderHealth();
  const calls = stubFetch({
    'openrouter.ai': [json(402, null)],
    'api.deepseek.com': [json(200, 'ответ резерва')],
  });

  const first = await llm.callAgentText({ system: 's', user: 'u' });
  check('the fallback provider serves the request', first.provider === 'deepseek', first.provider);
  check('the fallback text is returned', first.text === 'ответ резерва');
  check(
    'the primary is tried before the fallback',
    calls[0]?.includes('openrouter.ai') && calls[1]?.includes('api.deepseek.com'),
    calls.join(' | '),
  );
  check(
    'credits put the primary into cooldown',
    health.isProviderCooling('openrouter'),
    String(health.providerCooldownUntil('openrouter')),
  );
  check('the fallback stays healthy', !health.isProviderCooling('deepseek'));

  /* ------------------ следующий вызов не идёт в остывший ------------------ */

  const skipCalls = stubFetch({
    'openrouter.ai': [],
    'api.deepseek.com': [json(200, 'снова резерв')],
  });
  const second = await llm.callAgentText({ system: 's', user: 'u' });
  check('the cooling provider is skipped on the next call', second.provider === 'deepseek');
  check(
    'no request went to the cooling provider',
    skipCalls.every((url) => !url.includes('openrouter.ai')),
    skipCalls.join(' | '),
  );

  /* ---------------------------- восстановление ---------------------------- */

  health.resetProviderHealth();
  // Отказ «в прошлом»: пауза уже истекла, серия отказов ещё помнится.
  health.recordProviderFailure('openrouter', 'credits', Date.now() - 120_000);
  stubFetch({ 'openrouter.ai': [json(200, 'снова отвечает')] });
  const recovered = await llm.callAgentText({ system: 's', user: 'u' });
  check('an expired cooldown returns the provider to the ladder', recovered.provider === 'openrouter');
  const snapshot = health.healthSnapshot().find((entry) => entry.provider === 'openrouter');
  check('the success resets the failure streak', snapshot?.consecutiveFailures === 0);
  check('the success is recorded', typeof snapshot?.lastSuccessAt === 'number');

  /* ------------------------ retry на 429 той же ступени ------------------- */

  health.resetProviderHealth();
  delete process.env.OPENROUTER_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'sk-ds-test';
  const retryCalls = stubFetch({
    'api.deepseek.com': [json(429, null), json(200, 'после повтора')],
  });
  const retried = await llm.callAgentText({ system: 's', user: 'u' });
  check('a rate limit is retried and can succeed', retried.provider === 'deepseek', retried.provider);
  check('the retry went to the same provider', retryCalls.length === 2, String(retryCalls.length));

  /* ------------------------- 402 не повторяется -------------------------- */

  health.resetProviderHealth();
  const noRetryCalls = stubFetch({
    'api.deepseek.com': [json(402, null), json(402, null)],
  });
  let noRetry: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    noRetry = error;
  }
  check('a balance failure ends the ladder', noRetry instanceof llm.AgentLlmFailureError);
  check('a balance failure is not retried', noRetryCalls.length === 1, String(noRetryCalls.length));
  check(
    'the attempted rung is named',
    (noRetry as InstanceType<typeof llm.AgentLlmFailureError>).attempts[0]?.kind === 'credits',
  );
  check('the failing provider enters cooldown', health.isProviderCooling('deepseek'));

  /* ------------------- все остывают: последняя попытка -------------------- */

  health.resetProviderHealth();
  process.env.OPENROUTER_API_KEY = 'sk-or-test';
  delete process.env.DEEPSEEK_API_KEY;
  health.recordProviderFailure('openrouter', 'credits', Date.now());
  const lastResortCalls = stubFetch({
    'openrouter.ai': [json(402, null), json(402, null)],
  });
  let lastResort: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    lastResort = error;
  }
  check(
    'a fully cooling ladder still tries one provider',
    lastResort instanceof llm.AgentLlmFailureError,
    String(lastResort),
  );
  check('the last resort does not explode into all rungs', lastResortCalls.length === 1, String(lastResortCalls.length));

  /* --------------------------- откат флагом ------------------------------- */

  health.resetProviderHealth();
  health.recordProviderFailure('openrouter', 'credits', Date.now());
  process.env.LLM_HEALTH_ROUTING = '0';
  const disabledCalls = stubFetch({
    'openrouter.ai': [json(402, null), json(402, null)],
  });
  let disabled: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    disabled = error;
  }
  check('routing off restores the old order', disabled instanceof llm.AgentLlmFailureError);
  check(
    'both openrouter rungs are tried when routing is off',
    disabledCalls.length === 2,
    String(disabledCalls.length),
  );
  delete process.env.LLM_HEALTH_ROUTING;
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
} finally {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
