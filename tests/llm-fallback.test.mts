// OpenAI-совместимый резерв: цели, определение 402 и транспорт.
//
// Модели не вызываем: проверяем, что при живом ключе появляется gpt-4o-mini,
// локальная модель идёт второй, а 402 распознаётся как «кончился баланс», а не
// как поломка. Транспорт проверяем подменённым fetch.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  isBalanceFailure,
  openAiCompatibleTargets,
  postOpenAiCompatible,
} from '../lib/llm/openai-compatible.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const saved = {
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
  LOCAL_LLM_BASE_URL: process.env.LOCAL_LLM_BASE_URL,
  LOCAL_LLM_MODEL: process.env.LOCAL_LLM_MODEL,
  LOCAL_LLM_API_KEY: process.env.LOCAL_LLM_API_KEY,
};
const restore = () => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
};

try {
  delete process.env.OPENAI_API_KEY;
  delete process.env.LOCAL_LLM_BASE_URL;
  delete process.env.LOCAL_LLM_MODEL;
  check('no keys -> no targets', openAiCompatibleTargets().length === 0);

  process.env.OPENAI_API_KEY = 'sk-test';
  delete process.env.OPENAI_MODEL;
  delete process.env.OPENAI_BASE_URL;
  process.env.LOCAL_LLM_BASE_URL = 'http://localhost:11434/v1/';
  process.env.LOCAL_LLM_MODEL = 'llama3.1';
  delete process.env.LOCAL_LLM_API_KEY;

  const targets = openAiCompatibleTargets();
  check('OpenAI is first', targets[0]?.provider === 'openai', targets[0]?.provider);
  check('OpenAI defaults to gpt-4o-mini', targets[0]?.model === 'gpt-4o-mini', targets[0]?.model);
  check(
    'OpenAI default base URL is api.openai.com',
    targets[0]?.baseUrl === 'https://api.openai.com/v1',
    targets[0]?.baseUrl,
  );
  check('local model is second', targets[1]?.provider === 'local', targets[1]?.provider);
  check('local base URL is trimmed', targets[1]?.baseUrl === 'http://localhost:11434/v1', targets[1]?.baseUrl);
  check('local key is optional', targets[1]?.apiKey === '');

  process.env.OPENAI_MODEL = 'gpt-4.1-mini';
  process.env.OPENAI_BASE_URL = 'https://proxy.example/v1/';
  const custom = openAiCompatibleTargets()[0];
  check('OPENAI_MODEL overrides the default', custom?.model === 'gpt-4.1-mini', custom?.model);
  check('OPENAI_BASE_URL is trimmed', custom?.baseUrl === 'https://proxy.example/v1', custom?.baseUrl);

  check('402 is a balance failure', isBalanceFailure(new Error('DeepSeek 402: Insufficient Balance')));
  check('402 status is a balance failure', isBalanceFailure(Object.assign(new Error('x'), { status: 402 })));
  check('payment required text is a balance failure', isBalanceFailure(new Error('Payment Required')));
  check('500 is not a balance failure', !isBalanceFailure(new Error('DeepSeek 500: upstream')));
  check('429 is not a balance failure', !isBalanceFailure(new Error('OpenRouter 429: rate limit')));

  const realFetch = globalThis.fetch;
  let captured: { url: string; init: RequestInit } | null = null;
  globalThis.fetch = async (input, init) => {
    captured = { url: typeof input === 'string' ? input : input.toString(), init: init ?? {} };
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const payload = (await postOpenAiCompatible(custom, { model: custom.model, messages: [] }, 5_000)) as {
    choices?: unknown[];
  };
  check('transport posts to /chat/completions', captured?.url === 'https://proxy.example/v1/chat/completions', captured?.url);
  check('transport sends Bearer auth', (captured?.init.headers as Record<string, string>)?.authorization === 'Bearer sk-test');
  check('transport returns parsed JSON', Array.isArray(payload.choices));

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), { status: 402 });
  let message = '';
  try {
    await postOpenAiCompatible(custom, { model: custom.model, messages: [] }, 5_000);
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  check('transport prefixes provider and status', message.startsWith('OpenAI 402:'), message.slice(0, 40));
  check('402 from transport is a balance failure', isBalanceFailure(new Error(message)));

  globalThis.fetch = realFetch;
} finally {
  restore();
}

/* ══════════════════ Бесплатный резерв (free_fallback) ══════════════════════
 *
 * Три сценария из ТЗ + два краевых:
 *   1) 402 у платного → лёгкий запрос отвечает резерв с `degraded`;
 *   2) 401 у платного → тяжёлый отчёт не подменяется обрезком (`pending`);
 *   3) `LLM_FREE_FALLBACK_ENABLED=false` → поведение строго как раньше;
 *   4) резерв сам упал 429 → исходная ошибка наверх, без повторов;
 *   5) env-переопределение модели и потолка токенов.
 *
 * Сети нет: fetch подменён, Supabase выключен, трейс — во временный JSONL.
 */

const freeDir = mkdtempSync(join(tmpdir(), 'mono-free-fallback-'));
/** Настоящий fetch: предыдущий блок уже восстановил его, но переменная там блочная. */
const sectionFetch = globalThis.fetch;
const freeSaved: Record<string, string | undefined> = {
  MONO_AGENT_TRACE_STORE: process.env.MONO_AGENT_TRACE_STORE,
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY,
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  VIBECODE_API_KEY: process.env.VIBECODE_API_KEY,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  LOCAL_LLM_BASE_URL: process.env.LOCAL_LLM_BASE_URL,
  LOCAL_LLM_MODEL: process.env.LOCAL_LLM_MODEL,
  GROQ_API_KEY: process.env.GROQ_API_KEY,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
  AGENTS_EXEC_MODEL: process.env.AGENTS_EXEC_MODEL,
  AGENTS_FALLBACK_MODEL: process.env.AGENTS_FALLBACK_MODEL,
  LLM_FREE_FALLBACK_ENABLED: process.env.LLM_FREE_FALLBACK_ENABLED,
  LLM_FREE_FALLBACK_MODEL: process.env.LLM_FREE_FALLBACK_MODEL,
  LLM_FREE_FALLBACK_MAX_TOKENS: process.env.LLM_FREE_FALLBACK_MAX_TOKENS,
  LLM_RETRY_MAX: process.env.LLM_RETRY_MAX,
  LLM_RETRY_BACKOFF_MS: process.env.LLM_RETRY_BACKOFF_MS,
};
const restoreFree = () => {
  for (const [key, value] of Object.entries(freeSaved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
};

interface RecordedCall {
  url: string;
  body: Record<string, unknown>;
}

function jsonResponse(status: number, content: string | null): Response {
  const payload =
    content === null
      ? JSON.stringify({ error: { message: `provider error ${status}` } })
      : JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 3, completion_tokens: 2 } });
  return new Response(payload, { status, headers: { 'content-type': 'application/json' } });
}

/** Подменить fetch: запомнить URL и тело, ответить по модели в теле запроса. */
function stubFreeFetch(
  handler: (body: Record<string, unknown>) => Response,
): RecordedCall[] {
  const calls: RecordedCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ url, body });
    return handler(body);
  }) as typeof fetch;
  return calls;
}

try {
  process.env.MONO_AGENT_TRACE_STORE = join(freeDir, 'traces.jsonl');
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
  // Один платный провайдер: вторая ступень того же ключа не нужна, иначе
  // тест проверял бы длину лестницы, а не переход на резерв.
  process.env.OPENROUTER_API_KEY = 'sk-or-free-test';
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.VIBECODE_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.LOCAL_LLM_BASE_URL;
  delete process.env.LOCAL_LLM_MODEL;
  delete process.env.GROQ_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  process.env.AGENTS_EXEC_MODEL = 'test-paid-model';
  process.env.AGENTS_FALLBACK_MODEL = 'test-paid-model';
  process.env.LLM_FREE_FALLBACK_ENABLED = '1';
  delete process.env.LLM_FREE_FALLBACK_MODEL;
  process.env.LLM_FREE_FALLBACK_MAX_TOKENS = '1024';
  process.env.LLM_RETRY_BACKOFF_MS = '5';

  const llm = await import('../lib/agents/llm.ts');
  const health = await import('../lib/llm/health.ts');
  const failures = await import('../lib/llm/failures.ts');
  const free = await import('../lib/llm/free-fallback.ts');

  const FREE_MODEL = free.FREE_FALLBACK_DEFAULT_MODEL;

  /**
   * Дефолт резерва — модель из живого каталога.
   *
   * Проверка не «модель красивая», а «резерв не мёртв»: OpenRouter убрал
   * meta-llama/llama-3.3-70b-instruct:free, и весь бесплатный контур молча
   * перестал работать на проде. Такой дефолт нельзя оставлять без теста.
   */
  check('the free fallback default is a :free model', FREE_MODEL.endsWith(':free'), FREE_MODEL);
  check(
    'the retired llama default is not used',
    FREE_MODEL !== 'meta-llama/llama-3.3-70b-instruct:free',
    FREE_MODEL,
  );

  /* 1. Основной провайдер 402 → лёгкий запрос уходит на free_fallback. */

  health.resetProviderHealth();
  let calls = stubFreeFetch((body) =>
    String(body.model) === FREE_MODEL ? jsonResponse(200, 'ответ резерва') : jsonResponse(402, null),
  );
  const light = await llm.callAgentText({ system: 's', user: 'u' });

  check('402 light request: the free fallback serves it', light.provider === 'free_fallback', light.provider);
  check('free fallback is marked degraded', light.degraded === true && light.source === 'free_fallback');
  check('free fallback returns the model answer', light.text === 'ответ резерва', light.text);
  check('the paid rung is tried first', calls[0]?.body.model === 'test-paid-model', String(calls[0]?.body.model));
  check('the reserve uses the free model tag', String(calls[1]?.body.model).endsWith(':free'), String(calls[1]?.body.model));
  check(
    'the reserve request is capped by max tokens',
    Number(calls[1]?.body.max_tokens) <= free.FREE_FALLBACK_DEFAULT_MAX_TOKENS,
    String(calls[1]?.body.max_tokens),
  );
  check('the paid provider still cools down', health.isProviderCooling('openrouter'));

  /* 2. Основной провайдер 401 → тяжёлый отчёт не подменяется обрезком. */

  health.resetProviderHealth();
  calls = stubFreeFetch(() => jsonResponse(401, null));
  let heavy: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u', maxTokens: 1_400 });
  } catch (error) {
    heavy = error;
  }
  check(
    '401 heavy report: typed degradation, not a generic failure',
    heavy instanceof llm.LlmBalanceExhaustedError,
    String(heavy),
  );
  const heavyError = heavy as InstanceType<typeof llm.LlmBalanceExhaustedError>;
  check(
    'degradation names the reason and waits',
    heavyError.reason === 'llm_balance_exhausted' && heavyError.pending === true && heavyError.degraded === true,
  );
  check('heavy request never reaches the free reserve', calls.length === 1, String(calls.length));
  check('heavy request has no free answer to return', !('text' in heavyError));
  const details = failures.llmFailureDetails(heavy);
  check(
    'audit details keep degraded and the reason',
    details.degraded === true && details.reason === 'llm_balance_exhausted',
    JSON.stringify(details),
  );

  /* 3. LLM_FREE_FALLBACK_ENABLED=false → поведение строго как раньше. */

  health.resetProviderHealth();
  process.env.LLM_FREE_FALLBACK_ENABLED = '0';
  calls = stubFreeFetch(() => jsonResponse(402, null));
  let disabled: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    disabled = error;
  }
  check(
    'disabled reserve: the old failure type and no degradation',
    disabled instanceof llm.AgentLlmFailureError && !(disabled instanceof llm.LlmBalanceExhaustedError),
    String(disabled),
  );
  check('disabled reserve: no free request was made', calls.length === 1, String(calls.length));
  const disabledError = disabled as InstanceType<typeof llm.AgentLlmFailureError>;
  check('disabled reserve: attempts stay paid-only', disabledError.providersTried.join(',') === 'openrouter');
  process.env.LLM_FREE_FALLBACK_ENABLED = '1';

  /* 4. Резерв сам упал 429 → исходная ошибка, без повторов. */

  health.resetProviderHealth();
  process.env.LLM_RETRY_MAX = '1';
  calls = stubFreeFetch((body) =>
    String(body.model) === FREE_MODEL ? jsonResponse(429, null) : jsonResponse(402, null),
  );
  let freeFailed: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    freeFailed = error;
  }
  check(
    'free fallback failure is an honest ladder failure',
    freeFailed instanceof llm.AgentLlmFailureError && !(freeFailed instanceof llm.LlmBalanceExhaustedError),
    String(freeFailed),
  );
  const freeFailedError = freeFailed as InstanceType<typeof llm.AgentLlmFailureError>;
  check(
    'the failed reserve is named in attempts',
    freeFailedError.providersTried.includes('free_fallback'),
    freeFailedError.providersTried.join(','),
  );
  check(
    'the reserve is not retried',
    freeFailedError.attempts.filter((attempt) => attempt.provider === 'free_fallback').length === 1,
  );
  check(
    'only one request went to the reserve',
    calls.filter((call) => String(call.body.model) === FREE_MODEL).length === 1,
    String(calls.length),
  );

  /* 5. Env-переопределение модели и потолка токенов. */

  health.resetProviderHealth();
  process.env.LLM_FREE_FALLBACK_MODEL = 'google/gemma-3-27b-it:free';
  process.env.LLM_FREE_FALLBACK_MAX_TOKENS = '512';
  calls = stubFreeFetch((body) =>
    String(body.model) === 'google/gemma-3-27b-it:free'
      ? jsonResponse(200, 'ответ gemma')
      : jsonResponse(402, null),
  );
  const custom = await llm.callAgentText({ system: 's', user: 'u', maxTokens: 400 });
  check('the model override is used', custom.model === 'google/gemma-3-27b-it:free', custom.model);
  check('the token cap override is applied', Number(calls[1]?.body.max_tokens) === 400, String(calls[1]?.body.max_tokens));
  check('the override answers as a degraded reserve', custom.degraded === true && custom.text === 'ответ gemma');

  const freeTarget = free.freeFallbackTarget();
  check('target reports the free provider id', freeTarget?.provider === 'free_fallback');
  check('target reports the OpenRouter upstream', freeTarget?.upstream === 'openrouter', freeTarget?.upstream);
} finally {
  globalThis.fetch = sectionFetch;
  restoreFree();
  rmSync(freeDir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
