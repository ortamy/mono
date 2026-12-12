// Лестница провайдеров агентов: причина отказа должна доезжать до оператора.
//
// До этого теста `callAgentText` бросал безымянное «All LLM providers failed»,
// а провайдер, HTTP-статус и класс причины оставались в `console.warn`.
// Проверяем без сети: `fetch` подменён, Supabase выключен, трейс пишется в
// временный JSONL — ровно как в dev/файловом режиме.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-llm-failures-'));
process.env.MONO_AGENT_TRACE_STORE = join(dir, 'traces.jsonl');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.LOCAL_LLM_BASE_URL;
delete process.env.LOCAL_LLM_MODEL;
delete process.env.AGENTS_FALLBACK_MODEL;
process.env.OPENROUTER_API_KEY = 'sk-or-test';
process.env.DEEPSEEK_API_KEY = 'sk-ds-test';
process.env.VIBECODE_API_KEY = 'vk-test';
// Тест про классификацию отказов платной лестницы: бесплатный резерв выключен,
// иначе последняя ступень добавила бы свою попытку и охват ошибки. Поведение
// резерва проверяет tests/llm-fallback.test.mts.
process.env.LLM_FREE_FALLBACK_ENABLED = '0';
// Повтор после 429 — часть поведения, но в тесте пауза не должна стоить секунд.
process.env.LLM_RETRY_BACKOFF_MS = '5';

const llm = await import('../lib/agents/llm.ts');
const health = await import('../lib/llm/health.ts');
const failures = await import('../lib/llm/failures.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const realFetch = globalThis.fetch;

/** Что ответить конкретному хосту: статус и тело. */
function stubFetch(table: Record<string, { status: number; body: string }>) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push(url);
    const host = Object.keys(table).find((key) => url.includes(key));
    if (!host) throw new Error(`unexpected fetch: ${url}`);
    const { status, body } = table[host];
    return new Response(body, { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

/** Дождаться fire-and-forget записи трейса: файл пишется после промиса. */
async function waitForTraceLines(expected: number, timeoutMs = 2000): Promise<unknown[]> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (existsSync(process.env.MONO_AGENT_TRACE_STORE as string)) {
      const lines = readFileSync(process.env.MONO_AGENT_TRACE_STORE as string, 'utf8')
        .split('\n')
        .filter(Boolean);
      if (lines.length >= expected) return lines.map((line) => JSON.parse(line) as unknown);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return [];
}

try {
  /* --------------------------- все провайдеры упали ------------------------ */

  const calls = stubFetch({
    'openrouter.ai': {
      status: 402,
      body: JSON.stringify({ error: { message: 'Insufficient credits' } }),
    },
    'api.deepseek.com': {
      status: 401,
      body: JSON.stringify({ error: { message: 'Authentication Fails' } }),
    },
    'vibecode.moe': { status: 429, body: JSON.stringify({ error: { message: 'rate limit' } }) },
  });

  let caught: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    caught = error;
  }

  check('ladder throws a typed failure', caught instanceof llm.AgentLlmFailureError, String(caught));
  const failure = caught as InstanceType<typeof llm.AgentLlmFailureError>;
  // openrouter (main), deepseek, openrouter (fallback model), vibecode + один
  // повтор 429 на последней ступени: retry разрешён только для retryable-класса.
  check('every configured rung was tried', failure.attempts.length === 5, String(failure.attempts.length));
  check(
    'attempts carry provider, status and kind',
    failure.attempts[0]?.provider === 'openrouter' &&
      failure.attempts[0]?.status === 402 &&
      failure.attempts[0]?.kind === 'credits',
    JSON.stringify(failure.attempts[0]),
  );
  check(
    'deepseek auth is classified',
    failure.attempts[1]?.provider === 'deepseek' && failure.attempts[1]?.kind === 'auth',
  );
  check(
    'rate limit is classified',
    failure.attempts[3]?.provider === 'vibecode' && failure.attempts[3]?.kind === 'rate_limit',
  );
  check(
    'providers are deduplicated for the operator',
    failure.providersTried.join(',') === 'openrouter,deepseek,vibecode',
    failure.providersTried.join(','),
  );
  check('message names the providers', /All LLM providers failed: .*openrouter 402/.test(failure.message), failure.message);
  check('message names deepseek', failure.message.includes('deepseek 401'));
  check(
    'rate limit is retried once before the next provider',
    failure.attempts[4]?.provider === 'vibecode' && failure.attempts[4]?.kind === 'rate_limit',
    JSON.stringify(failure.attempts[4]),
  );
  check(
    'credits is not retried',
    failure.attempts.filter((attempt) => attempt.provider === 'deepseek').length === 1,
  );
  check('fetch was called once per try', calls.length === 5, String(calls.length));

  const details = failures.llmFailureDetails(failure);
  check('details expose the first failing provider', details.provider === 'openrouter');
  check('details expose the class', details.kind === 'credits');
  check('details expose the status', details.status === 402);

  const traces = await waitForTraceLines(4);
  check('a trace line was written per failed try', traces.length >= 5, String(traces.length));
  const trace = traces[0] as {
    name?: string;
    status?: string;
    attributes?: Record<string, unknown>;
  };
  check('trace event is llm_call', trace.name === 'llm_call', String(trace.name));
  check('trace marks the failure', trace.status === 'error', String(trace.status));
  check('trace keeps the provider', trace.attributes?.provider === 'openrouter');
  check('trace keeps the class', trace.attributes?.kind === 'credits', String(trace.attributes?.kind));
  check('trace keeps the status', trace.attributes?.status === 402);

  /* ------------------------------ дедлайн --------------------------------- */

  globalThis.fetch = realFetch;
  let deadline: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u', deadlineAt: Date.now() - 1 });
  } catch (error) {
    deadline = error;
  }
  check('deadline is a typed error', deadline instanceof llm.AgentDeadlineError, String(deadline));
  const deadlineError = deadline as InstanceType<typeof llm.AgentDeadlineError>;
  check('deadline names its kind', deadlineError.kind === 'timeout');
  check('deadline is flagged for routes', deadlineError.deadlineExceeded === true);
  check('deadline has no fake provider attempts', deadlineError.attempts.length === 0);

  /* --------------------------- пустой ответ модели ------------------------ */

  // Состояние здоровья — на процесс: перед новым сценарием его сбрасываем,
  // иначе открытый cooldown OpenRouter из прошлого кейса изменит лестницу.
  health.resetProviderHealth();
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.VIBECODE_API_KEY;
  stubFetch({
    'openrouter.ai': {
      status: 200,
      body: JSON.stringify({ choices: [{ message: { content: '   ' } }] }),
    },
  });
  let empty: unknown;
  try {
    await llm.callAgentText({ system: 's', user: 'u' });
  } catch (error) {
    empty = error;
  }
  const emptyFailure = empty as InstanceType<typeof llm.AgentLlmFailureError>;
  check('empty answer is a typed failure', emptyFailure instanceof llm.AgentLlmFailureError);
  check(
    'empty answer is bad_response, not network',
    emptyFailure.attempts[0]?.kind === 'bad_response',
    String(emptyFailure.attempts[0]?.kind),
  );
  check('empty answer has no fake status', emptyFailure.attempts[0]?.status === undefined);

  /* ------------------------------- успех ---------------------------------- */

  stubFetch({
    'openrouter.ai': {
      status: 200,
      body: JSON.stringify({
        choices: [{ message: { content: 'готовый отчёт' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    },
  });
  const ok = await llm.callAgentText({ system: 's', user: 'u' });
  check('success returns the provider', ok.provider === 'openrouter', ok.provider);
  check('success keeps the model', ok.model === 'deepseek/deepseek-chat', ok.model);
  check('success keeps usage', ok.usage?.promptTokens === 10, String(ok.usage?.promptTokens));
  check('success returns trimmed text', ok.text === 'готовый отчёт');
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
} finally {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
