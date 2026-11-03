// Классификация отказов LLM-провайдера (OpenRouter/DeepSeek).
//
// Зачем отдельный тест: от класса ошибки зависит и запись в admin_actions, и
// HTTP-ответ /api/widget/chat. Ошибка классификации возвращает биллинг (402) в
// «неизвестную ошибку», и кончившийся баланс снова выглядит как поломка виджета.
// Проверяем без сети: форма ошибок такая же, как у OpenAI SDK и прямого вызова
// DeepSeek.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { callLLM, classifyLlmFailure } from '../lib/widget-agent.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/** Ошибка в форме OpenAI SDK: HTTP-статус лежит в поле status. */
const withStatus = (status: number, message: string) => Object.assign(new Error(message), { status });

// ── 1. Биллинг: 402 и «не хватает кредитов» ────────────────────────────────

const openRouterCredits = classifyLlmFailure(
  withStatus(
    402,
    '402 This request requires more credits, or fewer max_tokens. You requested up to 120 tokens, but can only afford 17.',
  ),
);
check('402 is credits', openRouterCredits.kind === 'credits', openRouterCredits.kind);
check('402 keeps status', openRouterCredits.status === 402, String(openRouterCredits.status));
check('402 is attributed to OpenRouter', openRouterCredits.provider === 'openrouter', openRouterCredits.provider);

const deepSeekCredits = classifyLlmFailure(
  new Error(
    'DeepSeek 402: {"error":{"message":"Insufficient Balance (request_id: 1)","type":"insufficient_balance_error"}}',
  ),
);
check('DeepSeek 402 is credits', deepSeekCredits.kind === 'credits', deepSeekCredits.kind);
check('DeepSeek 402 keeps status', deepSeekCredits.status === 402, String(deepSeekCredits.status));
check('DeepSeek is detected by message prefix', deepSeekCredits.provider === 'deepseek', deepSeekCredits.provider);

const vibecodeCredits = classifyLlmFailure(
  new Error(
    'Vibecode 402: {"error":{"message":"insufficient credits","type":"insufficient_balance_error"}}',
  ),
);
check('Vibecode 402 is credits', vibecodeCredits.kind === 'credits', vibecodeCredits.kind);
check('Vibecode 402 keeps status', vibecodeCredits.status === 402, String(vibecodeCredits.status));
check('Vibecode is detected by message prefix', vibecodeCredits.provider === 'vibecode', vibecodeCredits.provider);

const vibecodeRate = classifyLlmFailure(new Error('Vibecode 429: rate limit exceeded'));
check('Vibecode 429 is rate_limit', vibecodeRate.kind === 'rate_limit', vibecodeRate.kind);
check('Vibecode 429 keeps provider', vibecodeRate.provider === 'vibecode', vibecodeRate.provider);

const vibecodeDown = classifyLlmFailure(new Error('Vibecode 502: bad gateway'));
check('Vibecode 502 is unavailable', vibecodeDown.kind === 'unavailable', vibecodeDown.kind);
check('Vibecode 502 keeps provider', vibecodeDown.provider === 'vibecode', vibecodeDown.provider);

// ── 2. Лимит частоты и ключ ────────────────────────────────────────────────

const rateLimited = classifyLlmFailure(withStatus(429, '429 Too Many Requests'));
check('429 is rate_limit', rateLimited.kind === 'rate_limit', rateLimited.kind);
check('429 keeps status', rateLimited.status === 429, String(rateLimited.status));

const unauthorized = classifyLlmFailure(withStatus(401, '401 Unauthorized: invalid api key'));
check('401 is auth', unauthorized.kind === 'auth', unauthorized.kind);

// ── 3. Недоступность и неизвестные ошибки ──────────────────────────────────

const gateway = classifyLlmFailure(withStatus(502, '502 Bad Gateway: upstream error'));
check('502 is unavailable', gateway.kind === 'unavailable', gateway.kind);

const network = classifyLlmFailure(new Error('fetch failed'));
check('network failure is unavailable', network.kind === 'unavailable', network.kind);
check('network failure has no status', network.status === undefined);

const unknown = classifyLlmFailure(new Error('что-то пошло не так'));
check('unmatched text is unknown', unknown.kind === 'unknown', unknown.kind);

// ── 4. Роут действительно использует классификацию ─────────────────────────
//
// HTTP-путь с живым провайдером здесь не воспроизвести, поэтому проверяем два
// инварианта исходника: ответ на отказ модели собирается общим хелпером (JSON +
// CORS), а POST завёрнут в try/catch, чтобы неожиданная ошибка не превратилась
// в HTML 500 без CORS-заголовков.

const route = readFileSync(join(process.cwd(), 'app/api/widget/chat/route.ts'), 'utf8');
check('chat route wraps POST in a JSON-safe handler', route.includes('handleChatRequest') && route.includes('export async function POST'));
check('chat route returns structured LLM failures', route.includes('llmFailureResponse') && route.includes('llm_credits_exhausted'));
check('chat route classifies provider failures', route.includes('classifyLlmFailure'));

// ── 5. Лестница: Vibecode — последний рубеж, когда OpenRouter и DeepSeek легли ─
//
// Сеть подменяем на globalThis.fetch (тот же приём, что в agents-tasks.test.mts):
// OpenAI SDK для OpenRouter читает глобальный fetch при создании клиента, а
// callDeepSeek/callVibecode — при вызове. Поэтому 402 от обоих первых
// провайдеров и 200 с tool_calls от Vibecode проверяются без реальной сети.

const realFetch = globalThis.fetch;
const savedEnv = {
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  VIBECODE_API_KEY: process.env.VIBECODE_API_KEY,
  VIBECODE_BASE_URL: process.env.VIBECODE_BASE_URL,
  VIBECODE_MODEL: process.env.VIBECODE_MODEL,
};

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

const jsonResponse = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

try {
  process.env.DEEPSEEK_API_KEY = 'test-deepseek';
  process.env.VIBECODE_API_KEY = 'test-vibecode';
  process.env.VIBECODE_BASE_URL = 'https://vibecode.test/v1';
  process.env.VIBECODE_MODEL = 'test-vibecode-model';

  const seen: string[] = [];
  let vibecodeBody: { tools?: Array<{ function?: { name?: string } }> } | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    seen.push(url);

    if (url.includes('openrouter.ai')) {
      return jsonResponse({ error: { message: '402 This request requires more credits' } }, 402);
    }
    if (url.includes('deepseek')) {
      return jsonResponse({ error: { message: 'Insufficient Balance' } }, 402);
    }
    if (url.includes('vibecode.test')) {
      vibecodeBody = JSON.parse(String(init?.body ?? '{}')) as {
        tools?: Array<{ function?: { name?: string } }>;
      };
      return jsonResponse(
        {
          id: 'chatcmpl-test',
          object: 'chat.completion',
          created: 0,
          model: 'test-vibecode-model',
          choices: [
            {
              index: 0,
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_test_1',
                    type: 'function',
                    function: {
                      name: 'book_appointment',
                      arguments:
                        '{"name":"Anna","phone":"+995555112233","date":"2026-11-05","time":"14:00","service":"cleaning"}',
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        },
        200,
      );
    }
    return new Response('unexpected url', { status: 500 });
  }) as typeof fetch;

  const result = await callLLM(
    [{ role: 'user', content: 'Book me for a cleaning on 2026-11-05 at 14:00' }],
    false,
    { withTools: true, mode: 'booking', openRouterKey: 'test-openrouter' },
  );

  check(
    'falls through to Vibecode when both first providers fail',
    result.provider === 'vibecode',
    result.provider,
  );
  check(
    'Vibecode is the last provider called',
    seen[seen.length - 1]?.startsWith('https://vibecode.test/') === true,
    seen[seen.length - 1],
  );
  check(
    'OpenRouter is attempted before Vibecode',
    seen.some((url) => url.includes('openrouter.ai')) === true,
  );
  check(
    'Vibecode receives the tool schema',
    vibecodeBody?.tools?.[0]?.function?.name === 'book_appointment',
  );
  check(
    'Vibecode tool_calls survive normalization',
    result.completion.choices[0]?.message?.tool_calls?.[0]?.function?.name === 'book_appointment',
  );

  // Здоровый OpenRouter не должен доходить до третьей ступени.
  const seenHealthy: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    seenHealthy.push(url);
    if (url.includes('openrouter.ai')) {
      return jsonResponse(
        {
          id: 'chatcmpl-healthy',
          object: 'chat.completion',
          created: 0,
          model: 'openrouter-model',
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: { role: 'assistant', content: 'Hello' },
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        },
        200,
      );
    }
    return new Response('unexpected url', { status: 500 });
  }) as typeof fetch;

  const direct = await callLLM(
    [{ role: 'user', content: 'Hi' }],
    false,
    { withTools: false, mode: 'booking', openRouterKey: 'test-openrouter' },
  );
  check('healthy OpenRouter short-circuits the ladder', direct.provider === 'openrouter', direct.provider);
  check(
    'Vibecode is not called when OpenRouter answers',
    seenHealthy.some((url) => url.includes('vibecode.test')) === false,
  );
} catch (error) {
  console.error(error);
  fail++;
} finally {
  globalThis.fetch = realFetch;
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
