/**
 * Проба видимости: спрашиваем AI-поисковик то, что спросил бы клиент, и смотрим,
 * упомянут ли сайт.
 *
 * Зачем отдельный модуль: это единственная часть AEO-Агента, которая ходит в
 * LLM. Всё остальное — детерминированный аудит (`lib/aeo-audit`). Смешивать
 * сеть с расчётом баллов в одном файле нельзя: тогда «не смогли спросить
 * модель» начнёт выглядеть как «сайт плохой».
 *
 * Что изменилось в v3:
 *   1. Промпты больше не брендовые. Их генерирует модель по нише и городу из
 *      title/description/H1 (`lib/ai-visibility/intent.ts`) — тот же движок, что
 *      у публичного сканера. Вопрос «что такое <бренд>» почти гарантировал
 *      упоминание и измерял формулировку, а не видимость.
 *   2. Отвечает поисковая модель (`perplexity/sonar`), а не чат без веба.
 *      Обычный chat-completions отвечает «по памяти», локальные сайты почти не
 *      цитирует, и Share of Voice у всех был бы 0%.
 *   3. Вместе с сырыми прогонами возвращаем `AuditVisibility` — ту же форму,
 *      что у публичного сканера. UI переиспользует один блок, а не собирает
 *      проценты из `runs` второй раз.
 *
 * Правила честности:
 *   1. Проба выключена по умолчанию (`AEO_PROBE_ENABLED`). Нет ключа или флага —
 *      `visibility: null`, и ось `Mentions` в отчёте честно `null`.
 *   2. Ошибка модели — это `found: null` и код ошибки, а НЕ «не упомянут».
 *      `false` значит «модель ответила и сайта в ответе нет» — сильное
 *      утверждение, и оно требует ответа.
 *   3. Ноль ответов — `visibility: null`, а не «0%». Недоступность провайдера
 *      не должна выглядеть как слабая видимость клиента.
 *   4. Модель ответов одна и записана в `meta.models`. Две модели = двойная цена
 *      и непонятно, чей ответ показывать; расширим, когда будет спрос.
 *
 * `AEO_PROBE_MODEL` сознательно не читаем: это старая настройка внутреннего
 * агента, обычно `openai/gpt-4o-mini`, и она вернула бы ответы «по памяти».
 * Модель ответов задаётся `AEO_VISIBILITY_MODEL` (по умолчанию `perplexity/sonar`).
 */

import type { AuditVisibility } from '@/lib/aeo-audit/types';
import { generateVisibilityQueries } from '@/lib/ai-visibility/intent';
import { ANSWER_SYSTEM_PROMPT } from '@/lib/ai-visibility/probe';

import { AEO_PROBE_PROMPT_COUNT, type AeoProbeMeta, type AeoProbeRun } from './types';

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';

/**
 * Поисковая модель по умолчанию, а НЕ обычный чат.
 *
 * `openai/gpt-4o-mini` отвечает «по памяти»: локальные клиники и отели он
 * цитирует редко, поэтому Share of Voice у всех был бы 0% — это выглядело бы
 * как поломка пробы, хотя измерение формально честное. `perplexity/sonar`
 * ходит в веб-поиск и возвращает ссылки, поэтому «2 из 5» отражает реальную
 * выдачу, а не отсутствие браузера у модели.
 */
const DEFAULT_MODEL = 'perplexity/sonar';

/**
 * Бесплатный резерв, когда на OpenRouter закончились кредиты. Проверен на
 * `nvidia/nemotron-3.5-lightning:free`: отдаёт содержательный ответ на локальный
 * запрос, но БЕЗ веб-поиска. Поэтому отчёт помечает такие ответы `fallback` и
 * предупреждает, что это память модели, а не выдача AI-поиска.
 *
 * Пустая строка/`0` в env отключает резерв.
 */
const DEFAULT_FALLBACK_MODEL = 'nvidia/nemotron-3.5-lightning:free';
/** Бесплатная модель для генерации JSON-запросов: короткий JSON, без веба. */
const DEFAULT_FALLBACK_INTENT_MODEL = 'cohere/north-mini-code:free';

/** Один вопрос — один запрос. Пять коротких ответов дешевле одного длинного. */
const PRIMARY_ANSWER_TOKENS = 400;
/** Резервной reasoning-модели нужно больше места, иначе content приходит пустым. */
const FALLBACK_ANSWER_TOKENS = 1_800;
const REQUEST_TIMEOUT_MS = 20_000;
/**
 * Бесплатная reasoning-модель отвечает дольше 20 секунд: при коротком таймауте
 * все пять запросов падают с `AbortError`, и SoV честно, но бесполезно `null`.
 * 45 секунд — потолок на один запрос; прогон из пяти остаётся в лимите роута.
 */
const FALLBACK_TIMEOUT_MS = 45_000;

/** Длинный ответ не нужен: в Tech Ops он только для диагностики. */
const MAX_STORED_ANSWER = 4_000;

export interface ProbePrompt {
  id: string;
  text: string;
}

export interface ProbeInput {
  /** Хост без `www` — по нему ищем упоминание. */
  siteHost: string;
  origin: string;
  title: string;
  h1: string;
  /** Нужны генератору интентов; старые вызовы без них получают пустые строки. */
  description?: string;
  headings?: readonly string[];
  lang?: string;
}

export interface ProbeOutcome {
  runs: AeoProbeRun[];
  /** Доля упоминаний от заданных запросов, 0–100. `null` — ни одного ответа. */
  score: number | null;
  meta: AeoProbeMeta;
  promptTokens: number;
  completionTokens: number;
  tokens: number;
  costUsd: number;
  /**
   * Готовая сводка для клиентского отчёта. `null` — запросы не сгенерировались
   * или ни один ответ не получен; UI обязан показать пустое состояние.
   */
  visibility: AuditVisibility | null;
}

/** Опции прогона: `fetchImpl`/`env`/`now` нужны тестам, в проде — дефолты. */
export interface ProbeRunOptions {
  onProgress?: (done: number, total: number) => Promise<void>;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

/**
 * Флаг читаем на каждый вызов: env может поменяться без рестарта в dev.
 *
 * Это отдельный флаг от публичного `AEO_VISIBILITY_ENABLED`: публичный сканер
 * включён по умолчанию при наличии ключа, а платный прогон не должен начинать
 * тратить токены без явного решения. Поэтому `AEO_PROBE_ENABLED=1` — единственный
 * способ включить пробу в отчёте.
 */
export function probeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.AEO_PROBE_ENABLED ?? '').trim().toLowerCase();
  if (flag !== '1' && flag !== 'true' && flag !== 'yes') return false;
  return Boolean(env.OPENROUTER_API_KEY?.trim());
}

/**
 * Модель ответов. `AEO_VISIBILITY_MODEL` — та же настройка, что у публичного
 * сканера. `AEO_PROBE_MODEL` не читаем: он вернул бы чат без веб-поиска.
 */
export function probeModel(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.AEO_VISIBILITY_MODEL?.trim();
  if (configured) return configured;

  const legacy = env.AEO_PROBE_MODEL?.trim();
  if (legacy) {
    console.warn(
      '[admin/aeo/probe] AEO_PROBE_MODEL ignored: use AEO_VISIBILITY_MODEL, ' +
        'otherwise the probe answers from memory and Share of Voice is meaningless',
    );
  }

  return DEFAULT_MODEL;
}

function disabled(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return normalized === '0' || normalized === 'false' || normalized === 'no';
}

/**
 * Бесплатная модель ответов. Нужна, когда основная поисковая вернула 402:
 * без неё отчёт остаётся без SoV. Это осознанный компромисс — качество ниже,
 * поэтому `visibility.fallback = true` и UI предупреждает.
 */
export function fallbackModel(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.AEO_VISIBILITY_FALLBACK_MODEL?.trim();
  if (raw && disabled(raw)) return '';
  return raw || DEFAULT_FALLBACK_MODEL;
}

/** Бесплатная модель генерации запросов: короткий JSON, веб ей не нужен. */
export function fallbackIntentModel(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.AEO_VISIBILITY_FALLBACK_INTENT_MODEL?.trim();
  if (raw && disabled(raw)) return '';
  return raw || DEFAULT_FALLBACK_INTENT_MODEL;
}

/**
 * Цена за 1k токенов. Для поисковой модели есть отдельная переменная: прайс
 * Perplexity отличается от чат-моделей. Нет ни одной — 0: токены всё равно
 * считаем, деньги — нет.
 */
function pricePer1k(env: NodeJS.ProcessEnv): number {
  const visibilityPrice = Number(env.AEO_VISIBILITY_PRICE_PER_1K_USD);
  if (Number.isFinite(visibilityPrice) && visibilityPrice > 0) return visibilityPrice;

  const parsed = Number(env.LLM_COST_PER_1K_TOKENS_USD);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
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

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]"'<>]+/gi) ?? [];
  // `Array.from`, а не спред: в проекте target ниже ES2015 для Set-итерации.
  return Array.from(new Set(matches.map((url) => url.replace(/[.,;:]+$/, ''))));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Упоминание: ссылка на сайт в цитатах/ответе или бренд в тексте.
 *
 * Бренд должен быть различимым: «Услуги» или «Цены» встречаются в любом ответе
 * про любую компанию, и такое совпадение раздуло бы клиентскую ось Mentions.
 * Поэтому текстовое совпадение требуем только для бренда из ≥2 слов и ≥10
 * символов; ссылки же проверяем всегда.
 */
export function mentionsSite(
  answer: string,
  citations: readonly string[],
  input: ProbeInput,
): boolean {
  const host = input.siteHost.toLowerCase().replace(/^www\./, '');
  if (!host) return false;

  if (citations.some((url) => hostOf(url) === host)) return true;
  if (answer.toLowerCase().includes(host)) return true;

  const brand = collapse(input.h1) || collapse(input.title);
  if (brand.length < 10 || brand.split(' ').length < 2) return false;
  return answer.toLowerCase().includes(brand.toLowerCase());
}

function rankOf(citations: readonly string[], siteHost: string): number | null {
  const host = siteHost.toLowerCase().replace(/^www\./, '');
  const index = citations.findIndex((url) => hostOf(url) === host);
  return index >= 0 ? index + 1 : null;
}

function errorStatus(message: string): number | null {
  const match = message.match(/\b(\d{3})\b/);
  const status = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(status) && status >= 400 && status <= 599 ? status : null;
}

/**
 * Интенты → промпты. Генератор уже отдаёт пять валидных запросов; здесь только
 * стабильные ID и защита от пустых/повторных строк.
 */
export function buildIntentPrompts(queries: readonly string[]): ProbePrompt[] {
  const prompts: ProbePrompt[] = [];
  const seen = new Set<string>();

  for (const query of queries) {
    const text = collapse(query);
    if (!text) continue;

    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    prompts.push({ id: `intent_${prompts.length + 1}`, text });
    if (prompts.length >= AEO_PROBE_PROMPT_COUNT) break;
  }

  return prompts;
}

/**
 * Сводка для клиента из сырых прогонов.
 *
 * `asked` — знаменатель, как в публичном контракте: «2 из 5» остаётся «2 из 5»,
 * даже если два запроса упали. `answered` нужен UI, чтобы это не читалось как
 * «0 упоминаний». Ноль ответов — `null`, а не 0%.
 */
export function visibilityFromRuns(
  runs: readonly AeoProbeRun[],
  input: {
    model: string;
    queryModel: string | null;
    measuredAt: string;
    /** `true` — ответы дала бесплатная резервная модель. */
    fallback?: boolean;
    /** `false` — ответы по памяти, без веб-поиска. */
    webSearch?: boolean;
  },
): AuditVisibility | null {
  if (runs.length === 0) return null;

  const answered = runs.filter((run) => run.found !== null).length;
  if (answered === 0) return null;

  const mentioned = runs.filter((run) => run.found === true).length;

  return {
    model: input.model,
    queryModel: input.queryModel,
    measuredAt: input.measuredAt,
    cached: false,
    asked: runs.length,
    answered,
    mentioned,
    percent: Math.round((mentioned / runs.length) * 100),
    queries: runs.map((run) => ({ query: run.prompt, mentioned: run.found })),
    fallback: input.fallback ?? false,
    webSearch: input.webSearch ?? true,
  };
}

interface ChatPayload {
  model?: unknown;
  choices?: Array<{
    message?: { content?: unknown; citations?: unknown; annotations?: unknown };
  }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
}

/** URL из `annotations[].url_citation.url` (OpenRouter web plugin). */
function annotationUrls(annotations: unknown): string[] {
  if (!Array.isArray(annotations)) return [];
  const urls: string[] = [];
  for (const item of annotations) {
    if (!item || typeof item !== 'object') continue;
    const citation = (item as { url_citation?: { url?: unknown } }).url_citation;
    if (citation && typeof citation.url === 'string' && citation.url) {
      urls.push(citation.url);
    }
  }
  return urls;
}

async function askOnce(
  input: ProbeInput,
  prompt: ProbePrompt,
  model: string,
  fetchImpl: typeof fetch,
  env: NodeJS.ProcessEnv,
  fallback = false,
): Promise<AeoProbeRun> {
  const startedAt = Date.now();
  const base: AeoProbeRun = {
    promptId: prompt.id,
    prompt: prompt.text,
    model,
    found: null,
    rank: null,
    citations: [],
    answer: '',
    httpStatus: null,
    durationMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    tokens: 0,
    costUsd: 0,
    error: null,
  };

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
          { role: 'user', content: prompt.text },
        ],
        temperature: 0,
        max_tokens: fallback ? FALLBACK_ANSWER_TOKENS : PRIMARY_ANSWER_TOKENS,
        // Free reasoning-модели иначе сжигают весь max_tokens на размышления
        // и возвращают пустой content.
        ...(fallback ? { reasoning: { effort: 'low' } } : {}),
      }),
      signal: AbortSignal.timeout(fallback ? FALLBACK_TIMEOUT_MS : REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return {
        ...base,
        httpStatus: response.status,
        durationMs: Date.now() - startedAt,
        error: `${response.status}: ${text.slice(0, 200)}`,
      };
    }

    const payload = (await response.json()) as ChatPayload;
    const message = payload.choices?.[0]?.message;
    const answer = collapse(String(message?.content ?? '')).slice(0, MAX_STORED_ANSWER);
    const declared = Array.isArray(message?.citations)
      ? message.citations
          .map((item) => (typeof item === 'string' ? item : ''))
          .filter((item) => item.length > 0)
      : [];
    // Ссылки могут прийти тремя путями: `citations`, аннотации OpenRouter и
    // URL прямо в тексте. Объединяем, иначе один провайдер теряет цитаты.
    const citations = Array.from(
      new Set([...declared, ...annotationUrls(message?.annotations), ...extractUrls(answer)]),
    );
    const actualModel =
      typeof payload.model === 'string' && payload.model.trim() ? payload.model.trim() : model;

    const found = answer.length > 0 ? mentionsSite(answer, citations, input) : null;
    const promptTokens = toCount(payload.usage?.prompt_tokens);
    const completionTokens = toCount(payload.usage?.completion_tokens);
    const tokens = toCount(payload.usage?.total_tokens) || promptTokens + completionTokens;
    const price = pricePer1k(env);

    return {
      ...base,
      model: actualModel,
      found,
      rank: found ? rankOf(citations, input.siteHost) : null,
      citations: citations.slice(0, 20),
      answer,
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      promptTokens,
      completionTokens,
      tokens,
      costUsd: price > 0 ? (tokens / 1000) * price : 0,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ...base,
      durationMs: Date.now() - startedAt,
      httpStatus: errorStatus(message),
      error: message.slice(0, 200),
    };
  }
}

/** Пустой исход: проба не дала ни запросов, ни ответов. Не бросает. */
function emptyOutcome(model: string, measuredAt: string): ProbeOutcome {
  return {
    runs: [],
    score: null,
    visibility: null,
    meta: { enabled: true, models: [model], prompts: 0, at: measuredAt },
    promptTokens: 0,
    completionTokens: 0,
    tokens: 0,
    costUsd: 0,
  };
}

/** 402/429/503 — повод переключиться на бесплатную модель, 401 — нет. */
function shouldFallback(run: AeoProbeRun): boolean {
  if (run.httpStatus === 402 || run.httpStatus === 429 || run.httpStatus === 503) return true;
  return /insufficient credits|requires more credits/i.test(run.error ?? '');
}

/**
 * Полный прогон: генерация пяти интентов и пять последовательных ответов.
 *
 * Последовательно, а не параллельно: прогресс в карточке должен быть честным,
 * а параллельные запросы упираются в лимиты провайдера.
 *
 * Не бросает: сбой генерации или отдельного ответа — это `visibility: null` /
 * `found: null`, а отчёт продолжается. Полная недоступность провайдера даёт
 * пустой исход, и Tech Ops видит, что проба не состоялась.
 *
 * Если у основной модели кончился баланс (402) или её рейт-лимит (429/503),
 * один раз переключаемся на бесплатную резервную. Это не «тот же замер»:
 * `visibility.fallback = true` и UI предупреждает, что ответы — по памяти.
 */
export async function runVisibilityProbe(
  input: ProbeInput,
  options: ProbeRunOptions = {},
): Promise<ProbeOutcome> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  const measuredAt = now().toISOString();
  const model = probeModel(env);
  const fallback = fallbackModel(env);

  let generated: { queries: string[]; model: string } | null = null;
  try {
    generated = await generateVisibilityQueries(
      {
        siteHost: input.siteHost,
        origin: input.origin,
        title: input.title,
        description: input.description ?? '',
        h1: input.h1,
        headings: input.headings ?? [],
        lang: input.lang ?? '',
      },
      {
        fetchImpl,
        env,
        // Генерация тоже может упереться в 402. Бесплатная модель без веба
        // здесь безопасна: она формулирует запросы, а не отвечает на них.
        fallbackModel: fallbackIntentModel(env),
      },
    );
  } catch (error) {
    // Генератор ловит свои ошибки сам; сюда попадает только неожиданное.
    console.warn(
      '[admin/aeo/probe] visibility query generation failed:',
      error instanceof Error ? error.message : String(error),
    );
    return emptyOutcome(model, measuredAt);
  }

  if (!generated) return emptyOutcome(model, measuredAt);

  const prompts = buildIntentPrompts(generated.queries);
  if (prompts.length === 0) return emptyOutcome(model, measuredAt);

  const runs: AeoProbeRun[] = [];
  let activeModel = model;
  let fallbackUsed = false;

  for (let index = 0; index < prompts.length; index += 1) {
    let run = await askOnce(input, prompts[index], activeModel, fetchImpl, env, fallbackUsed);

    if (!fallbackUsed && fallback && shouldFallback(run)) {
      fallbackUsed = true;
      activeModel = fallback;
      // Повторяем текущий запрос резервной моделью; следующие уже пойдут в неё.
      run = await askOnce(input, prompts[index], activeModel, fetchImpl, env, true);
    }

    runs.push(run);
    // Не глотаем ошибку прогресса: если строку перехватили, прогон должен
    // прекратиться, а не дожечь оставшиеся запросы в чужом отчёте.
    if (options.onProgress) await options.onProgress(index + 1, prompts.length);
  }

  const visibility = visibilityFromRuns(runs, {
    model: activeModel,
    queryModel: generated.model,
    measuredAt,
    fallback: fallbackUsed,
    webSearch: !fallbackUsed,
  });

  // Если основная модель ответила 402, её тоже показываем в meta: Tech Ops
  // должен видеть, что проба начиналась с неё, а не молча переехала на резерв.
  const actualModels = Array.from(
    new Set([...(fallbackUsed ? [model] : []), ...runs.map((run) => run.model)]),
  );

  return {
    runs,
    score: visibility?.percent ?? null,
    visibility,
    meta: {
      enabled: true,
      models: actualModels.length > 0 ? actualModels : [model],
      prompts: prompts.length,
      at: measuredAt,
    },
    promptTokens: runs.reduce((sum, run) => sum + run.promptTokens, 0),
    completionTokens: runs.reduce((sum, run) => sum + run.completionTokens, 0),
    tokens: runs.reduce((sum, run) => sum + run.tokens, 0),
    costUsd: runs.reduce((sum, run) => sum + run.costUsd, 0),
  };
}
