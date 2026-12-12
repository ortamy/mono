// Бюджет лестницы: дедлайн обрывает попытки и не даёт съесть maxDuration.
//
// Зачем отдельный тест: 240 с бюджета под 300 с функции — это гарантия, что
// failed-run будет записан. Если дедлайн не соблюдается, платформа убивает
// функцию, и Watchdog видит «всё спокойно». Тест намеренно медленный: провайдер
// отвечает дольше, чем осталось времени.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-llm-budget-'));
process.env.MONO_AGENT_TRACE_STORE = join(dir, 'traces.jsonl');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.LOCAL_LLM_BASE_URL;
delete process.env.LOCAL_LLM_MODEL;
delete process.env.VIBECODE_API_KEY;
process.env.OPENROUTER_API_KEY = 'sk-or-test';
// Тест про бюджет и дедлайн: бесплатный резерв выключен, иначе после 429
// лестница сделала бы ещё один бесплатный вызов и `calls` перестал бы быть
// мерой соблюдения бюджета.
process.env.LLM_FREE_FALLBACK_ENABLED = '0';
// Одна ступень у OpenRouter: дефолтная «дешёвая модель» иначе добавила бы
// второй прогон и тест проверял бы не бюджет, а длину лестницы.
process.env.AGENTS_EXEC_MODEL = 'test-model';
process.env.AGENTS_FALLBACK_MODEL = 'test-model';
process.env.LLM_RETRY_BACKOFF_MS = '5';

const llm = await import('../lib/agents/llm.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const realFetch = globalThis.fetch;

try {
  /* --------------- провайдер медленнее, чем осталось времени --------------- */

  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 80));
    return new Response(JSON.stringify({ error: { message: 'no balance' } }), {
      status: 402,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const started = Date.now();
  let caught: unknown;
  try {
    await llm.callAgentText({
      system: 's',
      user: 'u',
      deadlineAt: Date.now() + 40,
    });
  } catch (error) {
    caught = error;
  }
  const elapsed = Date.now() - started;

  check('the ladder stops on the deadline', caught instanceof llm.AgentDeadlineError, String(caught));
  const deadline = caught as InstanceType<typeof llm.AgentDeadlineError>;
  check('the deadline is typed for routes', deadline.kind === 'timeout' && deadline.deadlineExceeded === true);
  check('the deadline names the attempt', deadline.attempts.length === 1, String(deadline.attempts.length));
  check('only one provider was tried', calls === 1, String(calls));
  check('the call ended near the deadline, not at maxDuration', elapsed < 1_500, `${elapsed} ms`);

  /* --------------------- retry не превышает бюджет ------------------------- */

  calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: 'rate limit' } }), {
      status: 429,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  let noRetry: unknown;
  try {
    await llm.callAgentText({
      system: 's',
      user: 'u',
      deadlineAt: Date.now() + 2_000,
    });
  } catch (error) {
    noRetry = error;
  }
  check('a short budget prepares the failure', noRetry instanceof llm.AgentLlmFailureError, String(noRetry));
  check(
    'no retry when the remaining budget is under five seconds',
    calls === 1,
    String(calls),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
} finally {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
