import { oneLine } from '@/lib/ai-guard';

/**
 * Общий вызов модели для внутренних агентов админки.
 *
 * Провайдерская лестница та же, что была в `lib/agents/executive.ts` и
 * `lib/blog-ai.ts`: сначала OpenRouter, при 402/429/502 — прямой DeepSeek.
 * Ключи — те же переменные окружения, что уже настроены на Render.
 *
 * Модуль выделен, потому что оркестратору нужен JSON-ответ (план, прогноз), а
 * исполнителю — свободный Markdown. Дублировать две одинаковые лестницы в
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

/** Модель должна ответить за минуту; дольше — считаем провайдера недоступным. */
const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Vision-модель обрабатывает картинку дольше текстовой, а роут разрешает
 * 120 секунд: 15 секунд на скриншот + 90 секунд на ответ укладываются в лимит.
 */
const VISION_REQUEST_TIMEOUT_MS = 90_000;
const DEFAULT_MAX_TOKENS = 1400;
const DEFAULT_TEMPERATURE = 0.6;

export type AgentLlmProvider = 'openrouter' | 'deepseek';

export interface AgentLlmRequest {
  system: string;
  user: string;
  /** По умолчанию 0.6 — как у executive-отчётов. Для JSON-планов ниже. */
  temperature?: number;
  maxTokens?: number;
}

export interface AgentLlmResult {
  text: string;
  provider: AgentLlmProvider;
}

/**
 * Содержимое сообщения в формате OpenAI/OpenRouter.
 *
 * Текстовый вызов отправляет строку, vision-вызов — массив частей: текст
 * промпта и `image_url` со ссылкой на скриншот. Один и тот же `body()`
 * собирает оба варианта, чтобы не держать две почти одинаковые лестницы.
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

function body(request: AgentLlmRequest, model: string, imageUrl?: string): ProviderBody {
  const userContent: MessageContent = imageUrl
    ? [
        { type: 'text', text: request.user },
        { type: 'image_url', image_url: { url: imageUrl } },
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
  /** Прямая ссылка на изображение: включает мультимодальный payload. */
  imageUrl?: string;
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
      body(request, options.model ?? OPENROUTER_MODEL, options.imageUrl),
    ),
    signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(`OpenRouter ${response.status}: ${text.slice(0, 200)}`);
    // 402/429/502 — повод попробовать резервный провайдер, остальное пробрасываем.
    (error as Error & { retryable?: boolean }).retryable =
      response.status === 402 || response.status === 429 || response.status === 502;
    throw error;
  }

  return payloadText(await response.json());
}

async function callDeepSeek(request: AgentLlmRequest, key: string): Promise<string> {
  const baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body(request, process.env.DEEPSEEK_MODEL || 'deepseek-chat')),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`DeepSeek ${response.status}: ${text.slice(0, 200)}`);
  }

  return payloadText(await response.json());
}

/**
 * Сгенерировать текст. Бросает Error с понятным сообщением, если оба провайдера
 * недоступны, ключей нет или модель вернула пустой ответ: роут превратит это
 * в 502, а не в пустую карточку.
 */
export async function callAgentText(request: AgentLlmRequest): Promise<AgentLlmResult> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const deepSeekKey = process.env.DEEPSEEK_API_KEY;

  if (!openRouterKey && !deepSeekKey) {
    throw new Error('Не настроен ни OPENROUTER_API_KEY, ни DEEPSEEK_API_KEY');
  }

  let lastError: unknown = null;

  if (openRouterKey) {
    try {
      const text = await callOpenRouter(request, openRouterKey);
      if (!text.trim()) throw new Error('Модель вернула пустой ответ');
      return { text: text.trim(), provider: 'openrouter' };
    } catch (error) {
      lastError = error;
      const retryable = (error as { retryable?: boolean }).retryable;
      console.warn(
        '[agents/llm] OpenRouter failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
      if (!retryable || !deepSeekKey) throw error;
    }
  }

  if (deepSeekKey) {
    try {
      const text = await callDeepSeek(request, deepSeekKey);
      if (!text.trim()) throw new Error('Модель вернула пустой ответ');
      return { text: text.trim(), provider: 'deepseek' };
    } catch (error) {
      lastError = error;
      console.error(
        '[agents/llm] DeepSeek failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Не удалось получить ответ модели');
}

/**
 * Вызов vision-модели: тот же OpenRouter, но с картинкой в `image_url`.
 *
 * Почему без лестницы на DeepSeek: DeepSeek не принимает изображения. Тихо
 * отправить туда текстовую часть значило бы получить «аудит» модели, которая
 * сайт не видела. Поэтому здесь только OpenRouter, а вызывающая сторона
 * (executive.ts) при ошибке честно переходит на текстовый разбор.
 *
 * 402 (кончился баланс) — ожидаемая ошибка: админ увидит причину в отчёте.
 */
export async function callAgentVision(
  request: AgentLlmRequest & { imageUrl: string },
): Promise<AgentLlmResult> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (!openRouterKey) {
    throw new Error(
      'Для визуального аудита нужен OPENROUTER_API_KEY: DeepSeek не принимает изображения',
    );
  }

  const text = await callOpenRouter(request, openRouterKey, {
    model: OPENROUTER_VISION_MODEL,
    imageUrl: request.imageUrl,
    timeoutMs: VISION_REQUEST_TIMEOUT_MS,
  });
  if (!text.trim()) throw new Error('Vision-модель вернула пустой ответ');
  return { text: text.trim(), provider: 'openrouter' };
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
