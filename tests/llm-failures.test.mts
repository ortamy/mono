// Таксономия отказов LLM: один класс на весь проект.
//
// Зачем отдельный тест: от `kind` зависит и текст оператору, и запись в
// `admin_actions`, и будущее решение «повторять ли запрос». Ошибка
// классификации возвращает 402 в «неизвестную ошибку», и кончившийся баланс
// снова выглядит как поломка провайдера.
//
// Сети нет: проверяем чистые функции на формах ошибок, которые реально
// приходят от OpenAI SDK, прямого `fetch` DeepSeek и нашего транспорта.
import {
  classifyLlmFailure,
  httpStatusOf,
  isBalanceFailure,
  isRetryableKind,
  llmFailureDetails,
  normalizeLlmDetail,
  providerFromMessage,
  withLlmKind,
} from '../lib/llm/failures.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/** Ошибка в форме OpenAI SDK: HTTP-статус лежит в поле status. */
const withStatus = (status: number, message: string) => Object.assign(new Error(message), { status });

try {
  /* ------------------------------ статус ---------------------------------- */

  check('status comes from the field', httpStatusOf(withStatus(402, 'x')) === 402);
  check('status comes from the text', httpStatusOf(new Error('DeepSeek 429: slow down')) === 429);
  check('status ignores 2xx numbers', httpStatusOf(new Error('request 200 ok')) === undefined);
  check('status ignores a year', httpStatusOf(new Error('generated 2026')) === undefined);
  check('no status on a network error', httpStatusOf(new Error('fetch failed')) === undefined);

  /* ------------------------------ провайдер ------------------------------- */

  check('provider from OpenRouter prefix', providerFromMessage('OpenRouter 502: bad') === 'openrouter');
  check('provider from DeepSeek prefix', providerFromMessage('DeepSeek 402: x') === 'deepseek');
  check('provider from Vibecode prefix', providerFromMessage('Vibecode 402: x') === 'vibecode');
  check('provider from Local prefix', providerFromMessage('Local 500: x') === 'local');
  check(
    'provider from the free reserve prefix',
    providerFromMessage('Free fallback (OpenRouter) 429: x') === 'free_fallback',
    providerFromMessage('Free fallback (OpenRouter) 429: x'),
  );
  check('provider defaults to openrouter', providerFromMessage('402 credits') === 'openrouter');

  /* ------------------------------ классы ---------------------------------- */

  const credits = classifyLlmFailure(withStatus(402, 'requires more credits'));
  check('402 is credits', credits.kind === 'credits', credits.kind);
  check('402 keeps status', credits.status === 402);
  check('402 keeps provider', credits.provider === 'openrouter');

  const deepSeekCredits = classifyLlmFailure(
    new Error('DeepSeek 402: {"error":{"message":"Insufficient Balance"}}'),
  );
  check('DeepSeek 402 is credits', deepSeekCredits.kind === 'credits');
  check('DeepSeek 402 is attributed', deepSeekCredits.provider === 'deepseek');

  check(
    '402 balance text without a code is credits',
    classifyLlmFailure(new Error('Payment Required')).kind === 'credits',
  );
  check('429 is rate_limit', classifyLlmFailure(withStatus(429, 'slow')).kind === 'rate_limit');
  const freeRate = classifyLlmFailure(new Error('Free fallback (Groq) 429: rate limit exceeded'));
  check(
    'free fallback 429 is attributed to the reserve',
    freeRate.kind === 'rate_limit' && freeRate.provider === 'free_fallback',
    `${freeRate.provider}/${freeRate.kind}`,
  );
  check(
    '429 text without a code is rate_limit',
    classifyLlmFailure(new Error('rate limit exceeded')).kind === 'rate_limit',
  );
  check('401 is auth', classifyLlmFailure(withStatus(401, 'nope')).kind === 'auth');
  check(
    'invalid key text is auth',
    classifyLlmFailure(new Error('Incorrect API key provided')).kind === 'auth',
  );
  check('502 is unavailable', classifyLlmFailure(withStatus(502, 'bad gateway')).kind === 'unavailable');
  check('network error is unavailable', classifyLlmFailure(new Error('fetch failed')).kind === 'unavailable');
  check(
    'deadline text is timeout',
    classifyLlmFailure(new Error('Дедлайн запуска исчерпан')).kind === 'timeout',
  );
  check(
    'unmatched text is unknown',
    classifyLlmFailure(new Error('что-то пошло не так')).kind === 'unknown',
  );

  /* --------------------------- явный класс -------------------------------- */

  const emptyResponse = withLlmKind(new Error('Модель вернула пустой ответ'), 'bad_response');
  check('explicit kind wins over text', classifyLlmFailure(emptyResponse).kind === 'bad_response');

  /* ------------------------------ повтор ---------------------------------- */

  check('credits is not retryable', !isRetryableKind('credits'));
  check('auth is not retryable', !isRetryableKind('auth'));
  check('rate_limit is retryable', isRetryableKind('rate_limit'));
  check('unavailable is retryable', isRetryableKind('unavailable'));
  check('bad_response is retryable', isRetryableKind('bad_response'));

  /* --------------------------- нормализация ------------------------------- */

  check(
    'request ids are stripped',
    normalizeLlmDetail(new Error('x request_id=abc-123 y')) === 'x request_id=<id> y',
  );
  check(
    'long text is capped',
    normalizeLlmDetail(new Error('x'.repeat(500))).length === 300,
  );

  /* --------------------------- isBalanceFailure --------------------------- */

  check('402 is a balance failure', isBalanceFailure(withStatus(402, 'x')));
  check('402 text is a balance failure', isBalanceFailure(new Error('DeepSeek 402: Insufficient Balance')));
  check('429 is not a balance failure', !isBalanceFailure(withStatus(429, 'x')));

  /* --------------------------- детали отказа ------------------------------ */

  const failure = Object.assign(new Error('All LLM providers failed: openrouter 402 credits'), {
    attempts: [
      { provider: 'openrouter', kind: 'credits', status: 402 },
      { provider: 'deepseek', kind: 'auth', status: 401 },
    ],
  });
  const details = llmFailureDetails(failure);
  check('details take the first failing provider', details.provider === 'openrouter', details.provider);
  check('details take its kind', details.kind === 'credits');
  check('details take its status', details.status === 402);
  check(
    'details list every tried provider',
    (details.providersTried ?? []).join(',') === 'openrouter,deepseek',
    (details.providersTried ?? []).join(','),
  );

  const deadline = Object.assign(new Error('deadline'), {
    name: 'AgentDeadlineError',
    kind: 'timeout',
    deadlineExceeded: true,
    attempts: [],
  });
  check('deadline details are timeout', llmFailureDetails(deadline).kind === 'timeout');
  check('config error has no details', Object.keys(llmFailureDetails(new Error('нет ключей'))).length === 0);
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
