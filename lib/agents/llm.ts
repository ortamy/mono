import { oneLine } from '@/lib/ai-guard';

/**
 * Общий вызов модели для внутренних агентов админки.
 *
 * Провайдерская лестница: OpenRouter → прямой DeepSeek → Vibecode. Каждый
 * провайдер пробуется ровно один раз: повторять запрос к тому же ключу после
 * 402/401/5xx бессмысленно, а цикл ретраев только съедает таймаут запуска.
 *
 * Vibecode — последний рубеж на случай, когда кончился баланс у первых двух.
 * Это OpenAI-совместимый шлюз, поэтому тело запроса и разбор ответа общие с
 * OpenRouter/DeepSeek, а отличаются только адрес, ключ и модель.
 *
 * Модуль выделен, потому что оркестратору нужен JSON-ответ (план, прогноз), а
 * исполнителю — свободный Markdown. Дублировать одинаковые лестницы в
 * `executive.ts` и `orchestrator.ts` значило бы чинить ретраи дважды.
 */

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODEL = process.env.AGENTS_EXEC_MODEL || 'deepseek/deepseek-chat';

/**
 * Vision-модель для UI/UX-аудиторов. По умолчанию GPT-4o: умеет смотреть
 * скриншоты и отвечает на русском; `AGENTS_VISION_MODEL` позволяет переехать
 * на `anthropic/claude-3.5-sonnet` (или другую vision-модель) без правок кода.
 */
const OPENROUTER_VISION_MODEL = process.env.AGENTS_VISION_MODEL || 'openai/gpt-4o';

/**
 * Vibecode — OpenAI-совместимый шлюз и последний провайдер лестницы агентов.
 *
 * По умолчанию — `https://vibecode.moe/v1`: это тот же шлюз, через который в
 * репозитории работает Jev, и ключи `vk-...` выдаются именно там. Вариант
 * `vibecode.bitrix24.com/v1` — отдельный шлюз под ключи Bitrix24, его можно
 * включить через `VIBECODE_BASE_URL`. Прокси `api.vibecode.moe/v1` не
 * резолвится (DNS), поэтому дефолтом быть не может.
 *
 * Ключ — `VIBECODE_API_KEY`; без него провайдер просто выключен.
 *
 * Модель по умолчанию — `gpt-6-sol`: проверено живым запросом, что шлюз отдаёт
 * её по OpenAI-контракту и она возвращает корректный JSON. Модели `claude-*`
 * на этом шлюзе доступны только через `/v1/messages` (Anthropic-формат), а
 * `bitrix/bitrixgpt-5.5` из исходного ТЗ в каталоге отсутствует — поэтому
 * `VIBECODE_MODEL` нужен для выбора конкретной доступной модели.
 */
const VIBECODE_DEFAULT_BASE_URL = 'https://vibecode.moe/v1';
const VIBECODE_DEFAULT_MODEL = 'gpt-6-sol';

/**
 * Vision-модель на шлюзе Vibecode.
 *
 * Почему не `gpt-6-sol`: проверено живым запросом — обе модели принимают
 * `image_url` с base64, но `gemini-3-flash-preview` отвечает за ~2 секунды и
 * тратит ~1 400 токенов на скриншот, а `gpt-6-sol` — за ~10 секунд и ~6 000.
 * `claude-*` на этом шлюзе доступны только через `/v1/messages` и вернут 400,
 * поэтому в лестницу зрения не входят.
 */
const VIBECODE_DEFAULT_VISION_MODEL = 'gemini-3-flash-preview';

/** Модель должна ответить за минуту; дольше — считаем провайдера недоступным. */
const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Vision-модель обрабатывает картинку дольше текстовой, а роут разрешает
 * 120 секунд: 15 секунд на скриншот + 90 секунд на ответ укладываются в лимит.
 */
const VISION_REQUEST_TIMEOUT_MS = 90_000;
const DEFAULT_MAX_TOKENS = 1400;
const DEFAULT_TEMPERATURE = 0.6;

export type AgentLlmProvider = 'openrouter' | 'deepseek' | 'vibecode';

/**
 * Мягкий дедлайн вызывающей стороны.
 *
 * Аутрич запускает несколько модельных вызовов подряд в одном HTTP-запросе
 * админки; без общего дедлайна пять проспектов могли бы занять минуты и
 * упереться в лимит функции. `deadlineAt` — абсолютное время (ms epoch), после
 * которого новые провайдеры не пробуются, а запросу остаётся ровно столько
 * времени, сколько есть до дедлайна.
 */
export class AgentDeadlineError extends Error {
  constructor(message = 'Дедлайн запуска исчерпан') {
    super(message);
    this.name = 'AgentDeadlineError';
  }
}

export interface AgentLlmRequest {
  system: string;
  user: string;
  /** По умолчанию 0.6 — как у executive-отчётов. Для JSON-планов ниже. */
  temperature?: number;
  maxTokens?: number;
  /**
   * Потолок ожидания одной попытки провайдера. По умолчанию 60 секунд — этого
   * хватает отчёту на 1 400 токенов, но не длинному техническому заданию
   * (4 800 токенов). Роль может попросить больше; значение всё равно
   * зажимается мягким дедлайном `deadlineAt`.
   */
  timeoutMs?: number;
  /**
   * Абсолютный дедлайн (ms epoch). Если задан, каждый провайдер получает не
   * больше оставшегося времени; после дедлайна лестница бросает
   * `AgentDeadlineError`, а не продолжает жечь таймаут.
   */
  deadlineAt?: number;
}

export interface AgentLlmResult {
  text: string;
  provider: AgentLlmProvider;
  /** Конкретная модель: нужна аудиту, чтобы оператор видел, кто смотрел сайт. */
  model?: string;
}

/**
 * Содержимое сообщения в формате OpenAI/OpenRouter.
 *
 * Текстовый вызов отправляет строку, vision-вызов — массив частей: текст
 * промпта и `image_url` со ссылкой на скриншот. Один и тот же `body()`
 * собирает оба варианта, чтобы не держать две почти одинаковые лестницы.
 *
 * Картинок может быть две (desktop + mobile): текст идёт первым и подписывает
 * их («IMAGE 1 = …»), потому что OpenAI-контракт не даёт картинкам имён.
 */
type TextContentPart = { type: 'text'; text: string };
type ImageContentPart = { type: 'image_url'; image_url: { url: string } };
type MessageContent = string | Array<TextContentPart | ImageContentPart>;

interface ProviderBody {
  model: string;
  messages: Array<{ role: 'system' | 'user'; content: MessageContent }>;
  temperature: number;
  max_tokens: number;
}

function body(request: AgentLlmRequest, model: string, imageUrls?: string[]): ProviderBody {
  const images = (imageUrls ?? []).filter((url) => url.trim().length > 0);
  const userContent: MessageContent = images.length
    ? [
        { type: 'text', text: request.user },
        ...images.map((url): ImageContentPart => ({ type: 'image_url', image_url: { url } })),
      ]
    : request.user;

  return {
    model,
    messages: [
      { role: 'system', content: request.system },
      { role: 'user', content: userContent },
    ],
    temperature: request.temperature ?? DEFAULT_TEMPERATURE,
    max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
  };
}

function payloadText(payload: unknown): string {
  const choices = (payload as { choices?: Array<{ message?: { content?: string } }> }).choices;
  return choices?.[0]?.message?.content ?? '';
}

interface OpenRouterOptions {
  /** Другая модель для конкретного вызова (у vision своя). */
  model?: string;
  /** Прямые ссылки на изображения: включают мультимодальный payload. */
  imageUrls?: string[];
  timeoutMs?: number;
}

async function callOpenRouter(
  request: AgentLlmRequest,
  key: string,
  options: OpenRouterOptions = {},
): Promise<string> {
  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://mono-79im.onrender.com',
      'X-Title': 'mono. admin agents',
    },
    body: JSON.stringify(
      body(request, options.model ?? OPENROUTER_MODEL, options.imageUrls),
    ),
    signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    // Решение «пробовать следующего провайдера» принимает лестница ниже:
    // здесь только фиксируем статус и тело ответа для лога.
    throw new Error(`OpenRouter ${response.status}: ${text.slice(0, 200)}`);
  }

  return payloadText(await response.json());
}

async function callDeepSeek(
  request: AgentLlmRequest,
  key: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<string> {
  const baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body(request, process.env.DEEPSEEK_MODEL || 'deepseek-chat')),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`DeepSeek ${response.status}: ${text.slice(0, 200)}`);
  }

  return payloadText(await response.json());
}

/** База Vibecode без хвостового слэша: иначе вышло бы `.../v1//chat/completions`. */
function vibecodeBaseUrl(): string {
  const configured = process.env.VIBECODE_BASE_URL?.trim();
  return (configured || VIBECODE_DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function vibecodeModel(): string {
  return process.env.VIBECODE_MODEL?.trim() || VIBECODE_DEFAULT_MODEL;
}

function vibecodeVisionModel(): string {
  return process.env.VIBECODE_VISION_MODEL?.trim() || VIBECODE_DEFAULT_VISION_MODEL;
}

/**
 * Последний рубеж лестницы. Протокол — стандартный OpenAI
 * (`POST {base}/chat/completions`, ответ `{ choices: [{ message: { content } }] }`),
 * поэтому переиспользуем `body()` и `payloadText()`.
 *
 * Ключ отправляем дважды — `Authorization: Bearer` и `X-Api-Key`: шлюз
 * принимает оба варианта, а так запрос не зависит от того, какой заголовок
 * смотрит конкретная точка входа.
 */
async function callVibecode(
  request: AgentLlmRequest,
  key: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
  options: { model?: string; imageUrls?: string[] } = {},
): Promise<string> {
  const response = await fetch(`${vibecodeBaseUrl()}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      'X-Api-Key': key,
    },
    body: JSON.stringify(body(request, options.model ?? vibecodeModel(), options.imageUrls)),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Vibecode ${response.status}: ${text.slice(0, 200)}`);
  }

  return payloadText(await response.json());
}

/** Одна ступень лестницы: провайдер, его ключ и конкретный вызов. */
interface ProviderAttempt {
  provider: AgentLlmProvider;
  key: string;
  call: (key: string, timeoutMs: number) => Promise<string>;
}

/**
 * Сгенерировать текст через первую живую ступень лестницы.
 *
 * Порядок фиксирован: OpenRouter → DeepSeek → Vibecode. Каждый настроенный
 * провайдер пробуется ровно один раз, без повторов: ошибка одного — повод
 * перейти к следующему, а не упасть сразу. Если не задан ни один ключ, бросаем
 * ошибку конфигурации; если отказали все — одну общую, по которой дежурный
 * сразу видит, где искать баланс. Подробности остаются в логе.
 *
 * Роут превратит исключение в 502, а не в пустую карточку.
 */
export async function callAgentText(request: AgentLlmRequest): Promise<AgentLlmResult> {
  const attempts: ProviderAttempt[] = [];
  const deadlineAt = request.deadlineAt;

  if (typeof deadlineAt === 'number' && deadlineAt <= Date.now()) {
    throw new AgentDeadlineError('Дедлайн запуска исчерпан до вызова модели');
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (openRouterKey) {
    attempts.push({
      provider: 'openrouter',
      key: openRouterKey,
      call: (key, timeoutMs) => callOpenRouter(request, key, { timeoutMs }),
    });
  }

  const deepSeekKey = process.env.DEEPSEEK_API_KEY;
  if (deepSeekKey) {
    attempts.push({
      provider: 'deepseek',
      key: deepSeekKey,
      call: (key, timeoutMs) => callDeepSeek(request, key, timeoutMs),
    });
  }

  const vibecodeKey = process.env.VIBECODE_API_KEY;
  if (vibecodeKey) {
    attempts.push({
      provider: 'vibecode',
      key: vibecodeKey,
      call: (key, timeoutMs) => callVibecode(request, key, timeoutMs),
    });
  }

  if (attempts.length === 0) {
    throw new Error(
      'Не настроен ни OPENROUTER_API_KEY, ни DEEPSEEK_API_KEY, ни VIBECODE_API_KEY',
    );
  }

  const failures: string[] = [];

  for (const attempt of attempts) {
    const budget = request.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const remaining =
      typeof deadlineAt === 'number' ? deadlineAt - Date.now() : budget;
    if (remaining <= 0) {
      throw new AgentDeadlineError(
        `Дедлайн запуска исчерпан перед провайдером ${attempt.provider}`,
      );
    }

    const timeoutMs = Math.max(1, Math.min(budget, Math.floor(remaining)));

    try {
      const text = await attempt.call(attempt.key, timeoutMs);
      if (!text.trim()) throw new Error('Модель вернула пустой ответ');
      return { text: text.trim(), provider: attempt.provider };
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 200) : String(error);
      failures.push(`${attempt.provider}: ${detail}`);
      console.warn(`[agents/llm] ${attempt.provider} failed:`, detail);
    }
  }

  if (typeof deadlineAt === 'number' && deadlineAt <= Date.now()) {
    throw new AgentDeadlineError('Дедлайн запуска исчерпан во время провайдерской лестницы');
  }

  console.error('[agents/llm] all providers failed:', failures.join(' | '));
  throw new Error('All LLM providers failed. Check balances for OpenRouter, DeepSeek, and Vibecode.');
}

/**
 * Вызов vision-модели: картинки уходят частями `image_url`.
 *
 * Лестница короче текстовой и это осознанно: DeepSeek изображений не принимает
 * вовсе, поэтому его в ней нет. Порядок — OpenRouter (модель
 * `AGENTS_VISION_MODEL`, по умолчанию `openai/gpt-4o`) → Vibecode
 * (`VIBECODE_VISION_MODEL`, по умолчанию `gemini-3-flash-preview`).
 *
 * Зачем fallback. Проверено вживую: ключ OpenRouter на free-tier отвечает 402
 * («can only afford 2 tokens»), и визуальные аудиторы молча деградировали в
 * текст. Шлюз Vibecode уже настроен и принимает тот же OpenAI-формат с base64,
 * поэтому он — второй рубеж, а не «модель на всякий случай». Тихо подменить
 * картинку текстом нельзя: получился бы «аудит» модели, которая сайт не видела;
 * при отказе обоих вызывающая сторона обязана честно сказать об этом.
 *
 * `deadlineAt` учитывается: пакет аутрича зовёт зрение несколько раз подряд, и
 * один медленный провайдер не должен съесть дедлайн всего запуска.
 */
export interface AgentVisionRequest extends AgentLlmRequest {
  /** Одна картинка — старый вызов (`executive.ts`, Microlink). */
  imageUrl?: string;
  /** Несколько картинок: desktop + mobile. Приоритетнее `imageUrl`. */
  imageUrls?: string[];
}

export interface AgentVisionResult extends AgentLlmResult {
  model: string;
}

/** Две картинки — это уже 3 000+ токенов промпта; больше не нужно. */
const MAX_VISION_IMAGES = 2;

export async function callAgentVision(request: AgentVisionRequest): Promise<AgentVisionResult> {
  const images = (request.imageUrls ?? (request.imageUrl ? [request.imageUrl] : []))
    .map((url) => url.trim())
    .filter(Boolean)
    .slice(0, MAX_VISION_IMAGES);

  if (images.length === 0) {
    throw new Error('Для визуального аудита нужен хотя бы один скриншот');
  }

  const budget = request.timeoutMs ?? VISION_REQUEST_TIMEOUT_MS;
  const deadlineAt = request.deadlineAt;

  if (typeof deadlineAt === 'number' && deadlineAt <= Date.now()) {
    throw new AgentDeadlineError('Дедлайн запуска исчерпан до вызова vision-модели');
  }

  const attempts: Array<{
    provider: AgentLlmProvider;
    model: string;
    call: (timeoutMs: number) => Promise<string>;
  }> = [];

  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (openRouterKey) {
    const model = OPENROUTER_VISION_MODEL;
    attempts.push({
      provider: 'openrouter',
      model,
      call: (timeoutMs) =>
        callOpenRouter(request, openRouterKey, { model, imageUrls: images, timeoutMs }),
    });
  }

  const vibecodeKey = process.env.VIBECODE_API_KEY;
  if (vibecodeKey) {
    const model = vibecodeVisionModel();
    attempts.push({
      provider: 'vibecode',
      model,
      call: (timeoutMs) =>
        callVibecode(request, vibecodeKey, timeoutMs, { model, imageUrls: images }),
    });
  }

  if (attempts.length === 0) {
    throw new Error(
      'Для визуального аудита нужен OPENROUTER_API_KEY или VIBECODE_API_KEY',
    );
  }

  const failures: string[] = [];

  for (const attempt of attempts) {
    const remaining =
      typeof deadlineAt === 'number' ? deadlineAt - Date.now() : budget;
    if (remaining <= 0) {
      throw new AgentDeadlineError(
        `Дедлайн запуска исчерпан перед vision-провайдером ${attempt.provider}`,
      );
    }

    const timeoutMs = Math.max(1, Math.min(budget, Math.floor(remaining)));

    try {
      const text = await attempt.call(timeoutMs);
      if (!text.trim()) throw new Error('Vision-модель вернула пустой ответ');
      return { text: text.trim(), provider: attempt.provider, model: attempt.model };
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 200) : String(error);
      failures.push(`${attempt.provider}: ${detail}`);
      console.warn(`[agents/llm] vision ${attempt.provider} failed:`, detail);
    }
  }

  if (typeof deadlineAt === 'number' && deadlineAt <= Date.now()) {
    throw new AgentDeadlineError('Дедлайн запуска исчерпан во время vision-лестницы');
  }

  console.error('[agents/llm] vision providers failed:', failures.join(' | '));
  throw new Error(`Vision недоступен. ${failures.join(' | ')}`);
}

/**
 * Вытащить JSON-объект из ответа модели.
 *
 * Модель может обернуть JSON в ```json, добавить короткое пояснение до или
 * после. Поэтому берём от первого `{` до последнего `}` — это устойчивее, чем
 * `JSON.parse` всего ответа. Если объекта нет, честно бросаем: молча вернуть
 * пустой план означало бы запустить оркестратор в никуда.
 */
export function extractJsonObject(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error(`Модель вернула ответ без JSON-объекта: ${oneLine(text, 120)}`);
  }

  try {
    return JSON.parse(text.slice(start, end + 1)) as unknown;
  } catch (error) {
    throw new Error(
      `Не удалось разобрать JSON модели: ${error instanceof Error ? error.message.slice(0, 160) : 'ошибка'}`,
    );
  }
}

/** Вызов модели с JSON-контрактом. Температура ниже: план не должен «фантазировать». */
export async function callAgentJson(
  request: AgentLlmRequest,
): Promise<{ value: unknown; provider: AgentLlmProvider }> {
  const result = await callAgentText({ temperature: 0.2, ...request });
  return { value: extractJsonObject(result.text), provider: result.provider };
}
