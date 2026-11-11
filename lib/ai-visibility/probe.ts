/**
 * Проба видимости в AI-поисковике: 5 запросов клиента → ответы модели с
 * веб-поиском → доля ответов, где назван домен клиента (Share of Voice).
 *
 * Почему запросы генерирует модель (`intent.ts`), а не фиксированный список:
 * «лучшая стоматология в Тбилиси» нельзя захардкодить для всех ниш и городов.
 * Почему пробуем ровно пять: столько помещается в один экран отчёта и в один
 * бюджет публичного бесплатного скана.
 *
 * Правила честности:
 *   1. Нет ключа/фичи — `null`, а не ноль процентов.
 *   2. Ошибка одного запроса — `mentioned: null` в его строке, а не `false`.
 *      `false` значит «модель ответила и сайта в ответе нет».
 *   3. Ноль ответов — `null`: недоступность поисковой модели не должна выглядеть
 *      как слабая видимость клиента.
 *   4. Ошибки не бросаем наружу: публичный роут не должен получать 500 из-за
 *      чужого LLM.
 *
 * Токены считаем только для лога: публичному сканеру их некуда записывать, а
 * без строки в логах расход было бы невозможно заметить.
 */

import type { AuditVisibility, AuditVisibilityQuery } from '@/lib/aeo-audit/types';
import { extractUrls, mentionsSite } from '@/lib/ai-visibility/mention';
import {
  generateVisibilityQueries,
  type VisibilityIntentInput,
} from '@/lib/ai-visibility/intent';

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';

/**
 * Поисковая модель по умолчанию, а НЕ обычный чат.
 *
 * `openai/gpt-4o-mini` отвечает «по памяти»: локальные клиники и отели он
 * цитирует редко, поэтому Share of Voice у всех был бы 0% — это выглядело бы
 * как поломка сканера, хотя измерение формально честное. `perplexity/sonar`
 * ходит в веб-поиск и возвращает ссылки, поэтому «2 из 5» отражает реальную
 * выдачу, а не отсутствие браузера у модели.
 *
 * Переопределяется только `AEO_VISIBILITY_MODEL`. Наследие `AEO_PROBE_MODEL`
 * сюда намеренно не прокидывается: это модель внутреннего AEO-Агента, и она
 * снова вернула бы «ответы по памяти» без ведома владельца.
 */
const DEFAULT_MODEL = 'perplexity/sonar';

/** У каждого запроса свой таймаут: медленный ответ не должен съесть бюджет всех. */
const REQUEST_TIMEOUT_MS = 15_000;

/** Ответы короткие: нам важно имя компании, а не эссе. */
const MAX_ANSWER_TOKENS = 500;
/** Длинный ответ не храним: цитата в отчёте всё равно не нужна. */
const MAX_STORED_ANSWER = 4_000;

/**
 * Роль AI-поисковика, а не консультанта: просим называть конкретные компании и
 * сайты — иначе модель отвечает общими словами и упоминаний не бывает ни у кого.
 */
export const ANSWER_SYSTEM_PROMPT = [
  'Ты — AI-поисковик. Ответь на запрос пользователя по существу, как это сделал',
  'бы настоящий поиск с генерацией ответа.',
  'Если по теме уместно назвать конкретные компании, клиники, сервисы или сайты —',
  'назови их и, если знаешь, укажи адреса сайтов.',
  'Не упоминай, что ты языковая модель, и не извиняйся.',
].join('\n');

export interface VisibilityProbeOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  env?: NodeJS.ProcessEnv;
}

/**
 * Включена ли проба. По умолчанию — да, как только есть ключ OpenRouter:
 * отдельный флаг нужен, чтобы выключить пробу, не удаляя ключ у виджета.
 * Env читаем на каждый вызов: в dev он меняется без рестарта.
 */
export function visibilityEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.AEO_VISIBILITY_ENABLED ?? '').trim().toLowerCase();
  if (flag === '0' || flag === 'false' || flag === 'no') return false;
  return Boolean(env.OPENROUTER_API_KEY?.trim());
}

/**
 * Модель ответов. По умолчанию — поисковая (`perplexity/sonar`), потому что
 * обычный chat-completions без веб-поиска отвечает «по памяти» и локальные
 * сайты почти не цитирует: честный SoV тогда близок к нулю у всех клиентов.
 * `AEO_PROBE_MODEL` здесь не читаем — это настройка внутреннего AEO-Агента,
 * и её значение не должно молча отключать веб-поиск у публичного сканера.
 */
function answerModel(env: NodeJS.ProcessEnv): string {
  return env.AEO_VISIBILITY_MODEL?.trim() || DEFAULT_MODEL;
}

function baseUrl(env: NodeJS.ProcessEnv): string {
  return (env.OPENROUTER_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function toCount(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

interface ChatPayload {
  choices?: Array<{
    message?: { content?: unknown; citations?: unknown };
  }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
}

interface AnswerOutcome {
  item: AuditVisibilityQuery;
  tokens: number;
}

/** Цитаты из OpenAI-совместимого поля; иначе — URL из самого ответа. */
function citationsOf(message: { citations?: unknown } | undefined, answer: string): string[] {
  const declared = Array.isArray(message?.citations)
    ? message.citations
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    : [];
  return declared.length > 0 ? declared : extractUrls(answer);
}

/**
 * Один запрос к ChatGPT. Не бросает: любая ошибка — `mentioned: null`.
 *
 * `timeout` создаётся внутри: при `Promise.all` у каждого запроса свой
 * AbortSignal, иначе первый таймаут отменил бы остальные.
 */
async function askOnce(
  fetchImpl: typeof fetch,
  env: NodeJS.ProcessEnv,
  model: string,
  input: VisibilityIntentInput,
  query: string,
): Promise<AnswerOutcome> {
  const unanswered: AuditVisibilityQuery = { query, mentioned: null };

  try {
    const response = await fetchImpl(`${baseUrl(env)}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.OPENROUTER_API_KEY?.trim() ?? ''}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: ANSWER_SYSTEM_PROMPT },
          { role: 'user', content: query },
        ],
        temperature: 0,
        max_tokens: MAX_ANSWER_TOKENS,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) return { item: unanswered, tokens: 0 };

    const payload = (await response.json()) as ChatPayload;
    const message = payload.choices?.[0]?.message;
    const answer =
      typeof message?.content === 'string'
        ? collapse(message.content).slice(0, MAX_STORED_ANSWER)
        : '';

    const promptTokens = toCount(payload.usage?.prompt_tokens);
    const completionTokens = toCount(payload.usage?.completion_tokens);
    const tokens =
      toCount(payload.usage?.total_tokens) || promptTokens + completionTokens;

    // Пустой ответ — это не «не упомянут»: модель не ответила, судить не о чем.
    if (!answer) return { item: unanswered, tokens };

    const mentioned = mentionsSite(answer, citationsOf(message, answer), {
      siteHost: input.siteHost,
      title: input.title,
      h1: input.h1,
    });

    return { item: { query, mentioned }, tokens };
  } catch {
    return { item: unanswered, tokens: 0 };
  }
}

/**
 * Полный прогон: генерация пяти запросов и пять параллельных ответов.
 *
 * `null` — если запросы не сгенерировались или ни один ответ не получен.
 * Частичные ошибки сохраняются в `queries[]` (`mentioned: null`), а `percent`
 * считается от `asked`, чтобы «2 из 5» оставалось «2 из 5», даже если два
 * запроса упали.
 */
export async function measureVisibility(
  input: VisibilityIntentInput,
  options: VisibilityProbeOptions = {},
): Promise<AuditVisibility | null> {
  const env = options.env ?? process.env;
  if (!visibilityEnabled(env)) return null;

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  const model = answerModel(env);

  try {
    const generated = await generateVisibilityQueries(input, { fetchImpl, env });
    if (!generated || generated.queries.length === 0) return null;

    const results = await Promise.all(
      generated.queries.map((query) => askOnce(fetchImpl, env, model, input, query)),
    );
    const queries = results.map((result) => result.item);
    const asked = generated.queries.length;
    const answered = queries.filter((query) => query.mentioned !== null).length;
    const mentioned = queries.filter((query) => query.mentioned === true).length;

    // Ноль ответов — не «0% упоминаний»: провайдер недоступен, и UI обязан
    // показать пустое состояние, а не худший результат.
    if (answered === 0) return null;

    const tokens = results.reduce((sum, result) => sum + result.tokens, 0);
    console.info(
      `[ai-visibility] model=${model} asked=${asked} answered=${answered} mentioned=${mentioned} tokens=${tokens}`,
    );

    return {
      model,
      queryModel: generated.model,
      measuredAt: now().toISOString(),
      cached: false,
      asked,
      answered,
      mentioned,
      percent: asked > 0 ? Math.round((mentioned / asked) * 100) : null,
      queries,
    };
  } catch {
    // Сюда попасть не должны (askOnce ловит свои ошибки), но публичный скан не
    // имеет права упасть из-за пробы видимости.
    return null;
  }
}
