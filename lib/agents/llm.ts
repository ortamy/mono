import { oneLine } from '@/lib/ai-guard';

import { openAiCompatibleTargets, postOpenAiCompatible, type OpenAiCompatibleTarget } from '@/lib/llm/openai-compatible';
import { estimateCostUsd } from './pricing';
import { recordTraceEvent, type TraceContext } from './trace';
import type { AgentTokenUsage } from './types';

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
/**
 * Потолок ответа внутренних агентов (было 1400). Отчёт роли — это Markdown на
 * 2000–3000 символов, 1000 токенов хватает с запасом; лишнее только жгло бюджет
 * на каждом прогоне. Роли, которым нужен длинный ответ, передают свой `maxTokens`
 * явно (см. `lib/agents/prompts/*`).
 */
const DEFAULT_MAX_TOKENS = 1000;
const DEFAULT_TEMPERATURE = 0.6;

export type AgentLlmProvider = 'openrouter' | 'deepseek' | 'openai' | 'local' | 'vibecode';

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
  /**
   * Контекст трейса (092). Если задан, каждая попытка провайдера пишет
   * `llm_call` с провайдером, моделью, токенами, стоимостью и длительностью.
   * Без контекста (утилитарные вызовы вне агентов) трейс не пишется.
   */
  trace?: TraceContext;
}

export interface AgentLlmResult {
  text: string;
  provider: AgentLlmProvider;
  /** Конкретная модель: нужна аудиту, чтобы оператор видел, кто смотрел сайт. */
  model?: string;
  /** Токены из ответа провайдера; `undefined` — `usage` не пришёл. */
  usage?: AgentTokenUsage;
  /** Длительность успешной попытки, мс. */
  latencyMs?: number;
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

interface ProviderCallResult {
  text: string;
  usage?: AgentTokenUsage;
}

/**
 * Вытащить `usage` из OpenAI-совместимого ответа.
 *
 * OpenRouter/DeepSeek/Vibecode отдают `{prompt_tokens, completion_tokens}`;
 * некоторые шлюзы — `{input_tokens, output_tokens}`. Поддерживаем оба варианта.
 * Отсутствие `usage` — это `undefined`, а не `{0,0}`: ноль токенов был бы
 * ложным фактом и испортил бы среднюю стоимость.
 */
export function parseTokenUsage(payload: unknown): AgentTokenUsage | undefined {
  const usage = (
    payload as {
      usage?: {
        prompt_tokens?: unknown;
        completion_tokens?: unknown;
        input_tokens?: unknown;
        output_tokens?: unknown;
      };
    }
  )?.usage;
  if (!usage) return undefined;

  const prompt = Number(usage.prompt_tokens ?? usage.input_tokens);
  const completion = Number(usage.completion_tokens ?? usage.output_tokens);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return undefined;
  if (prompt < 0 || completion < 0) return undefined;

  return { promptTokens: Math.trunc(prompt), completionTokens: Math.trunc(completion) };
}

function payloadResult(payload: unknown): ProviderCallResult {
  const choices = (payload as { choices?: Array<{ message?: { content?: string } }> }).choices;
  const text = choices?.[0]?.message?.content ?? '';
  const usage = parseTokenUsage(payload);
  return usage ? { text, usage } : { text };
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
): Promise<ProviderCallResult> {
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

  return payloadResult(await response.json());
}

async function callDeepSeek(
  request: AgentLlmRequest,
  key: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<ProviderCallResult> {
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

  return payloadResult(await response.json());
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
): Promise<ProviderCallResult> {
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

  return payloadResult(await response.json());
}

/**
 * Прямой OpenAI-совместимый резерв: `gpt-4o-mini` или локальная модель.
 *
 * Зачем: у DeepSeek кончился баланс (402) — текстовая лестница агентов должна
 * получить независимый рантайм, не дожидаясь, пока Vibecode настроят. Тело
 * запроса то же, что у Vibecode: `body(request, model)` и общий `payloadResult`.
 */
async function callOpenAiCompatibleAgent(
  target: OpenAiCompatibleTarget,
  request: AgentLlmRequest,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<ProviderCallResult> {
  const payload = await postOpenAiCompatible(
    target,
    body(request, target.model) as unknown as Record<string, unknown>,
    timeoutMs,
  );
  return payloadResult(payload);
}

/** HTTP-статус из ошибки OpenAI SDK или из текста `Provider 402: …`. */
function httpStatusOf(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number' && status >= 100 && status <= 599) return status;
  const text = error instanceof Error ? error.message : String(error);
  const match = /\b(401|402|403|408|429|500|502|503|504)\b/.exec(text);
  return match ? Number(match[1]) : undefined;
}

/** Одна ступень лестницы: провайдер, его ключ, модель и конкретный вызов. */
interface ProviderAttempt {
  provider: AgentLlmProvider;
  model: string;
  key: string;
  call: (key: string, timeoutMs: number) => Promise<ProviderCallResult>;
}

/**
 * Записать попытку вызова модели в трейс (092).
 *
 * Пишем и успех, и ошибку: без неудачных попыток не видно, что провайдер
 * свалился на фолбэк и стоимость посчитана по другой модели. Тело ответа и
 * промпт не пишем — только цифры и короткий код ошибки.
 */
function traceLlmAttempt(
  request: AgentLlmRequest,
  params: {
    provider: AgentLlmProvider;
    model: string;
    attempt: number;
    latencyMs: number;
    status: 'ok' | 'error';
    usage?: AgentTokenUsage;
    error?: string;
  },
): void {
  if (!request.trace) return;
  const cost = estimateCostUsd(params.model, params.usage);
  void recordTraceEvent({
    ...request.trace,
    name: 'llm_call',
    startTime: new Date(Date.now() - params.latencyMs),
    endTime: new Date(),
    durationMs: params.latencyMs,
    status: params.status,
    attributes: {
      provider: params.provider,
      model: params.model,
      attempt: params.attempt,
      prompt_tokens: params.usage?.promptTokens ?? null,
      completion_tokens: params.usage?.completionTokens ?? null,
      cost_usd: cost,
      error: params.error ? params.error.slice(0, 300) : null,
    },
  });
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
      model: OPENROUTER_MODEL,
      key: openRouterKey,
      call: (key, timeoutMs) => callOpenRouter(request, key, { timeoutMs }),
    });
  }

  const deepSeekKey = process.env.DEEPSEEK_API_KEY;
  if (deepSeekKey) {
    const model = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
    attempts.push({
      provider: 'deepseek',
      model,
      key: deepSeekKey,
      call: (key, timeoutMs) => callDeepSeek(request, key, timeoutMs),
    });
  }

  /**
   * Дешёвый резерв OpenRouter между DeepSeek и Vibecode.
   *
   * 402/429 у `deepseek/deepseek-chat` не всегда значат, что на аккаунте
   * OpenRouter нет денег: лимит бывает на конкретную модель или минутное окно.
   * `gpt-4o-mini` дешевле и часто доступен там, где основная модель упёрлась в
   * лимит. Ключ тот же; выход за `AGENTS_FALLBACK_MODEL` не хардкодим, чтобы
   * сменить модель без деплоя. Попытка добавляется только если модель отличается
   * от основной, иначе это был бы повтор того же запроса.
   */
  const fallbackModel = process.env.AGENTS_FALLBACK_MODEL || 'openai/gpt-4o-mini';
  if (openRouterKey && fallbackModel !== OPENROUTER_MODEL) {
    const fallbackRequest: AgentLlmRequest = {
      ...request,
      maxTokens: Math.min(request.maxTokens ?? DEFAULT_MAX_TOKENS, 1000),
    };
    attempts.push({
      provider: 'openrouter',
      model: fallbackModel,
      key: openRouterKey,
      call: (key, timeoutMs) =>
        callOpenRouter(fallbackRequest, key, { timeoutMs, model: fallbackModel }),
    });
  }

  /**
   * Прямой OpenAI `gpt-4o-mini` и локальная модель.
   *
   * Независимы от OpenRouter: если у DeepSeek и агрегатора одновременно
   * кончился баланс, эти ступени ещё могут ответить. Без ключей массив пуст
   * и лестница остаётся прежней. Стоят перед Vibecode как более дешёвый или
   * локальный резерв.
   */
  for (const target of openAiCompatibleTargets()) {
    attempts.push({
      provider: target.provider,
      model: target.model,
      key: target.apiKey,
      call: (_key, timeoutMs) => callOpenAiCompatibleAgent(target, request, timeoutMs),
    });
  }

  const vibecodeKey = process.env.VIBECODE_API_KEY;
  if (vibecodeKey) {
    const model = vibecodeModel();
    attempts.push({
      provider: 'vibecode',
      model,
      key: vibecodeKey,
      call: (key, timeoutMs) => callVibecode(request, key, timeoutMs),
    });
  }

  if (attempts.length === 0) {
    throw new Error(
      'Не настроен ни один LLM-провайдер: нужен OPENROUTER_API_KEY, DEEPSEEK_API_KEY, OPENAI_API_KEY, LOCAL_LLM_BASE_URL или VIBECODE_API_KEY',
    );
  }

  const failures: string[] = [];

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    const budget = request.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const remaining =
      typeof deadlineAt === 'number' ? deadlineAt - Date.now() : budget;
    if (remaining <= 0) {
      throw new AgentDeadlineError(
        `Дедлайн запуска исчерпан перед провайдером ${attempt.provider}`,
      );
    }

    const timeoutMs = Math.max(1, Math.min(budget, Math.floor(remaining)));
    const startedAt = Date.now();

    try {
      const result = await attempt.call(attempt.key, timeoutMs);
      const latencyMs = Date.now() - startedAt;
      if (!result.text.trim()) throw new Error('Модель вернула пустой ответ');
      traceLlmAttempt(request, {
        provider: attempt.provider,
        model: attempt.model,
        attempt: index + 1,
        latencyMs,
        status: 'ok',
        usage: result.usage,
      });
      return {
        text: result.text.trim(),
        provider: attempt.provider,
        model: attempt.model,
        ...(result.usage ? { usage: result.usage } : {}),
        latencyMs,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 200) : String(error);
      const status = httpStatusOf(error);
      traceLlmAttempt(request, {
        provider: attempt.provider,
        model: attempt.model,
        attempt: index + 1,
        latencyMs: Date.now() - startedAt,
        status: 'error',
        error: detail,
      });
      failures.push(`${attempt.provider}: ${detail}`);
      // 402/429 — повод сразу идти к следующей ступени, а не повторять тот же
      // запрос: баланс и минутный лимит так не лечатся. 401/403 — ключ, его
      // тоже не лечим повтором. Логируем причину коротко, без тела ответа.
      const reason =
        status === 402
          ? 'insufficient balance'
          : status === 429
            ? 'rate limited'
            : status === 401 || status === 403
              ? 'auth failed'
              : 'failed';
      console.warn(
        `[agents/llm] ${attempt.provider} ${reason}${status ? ` (${status})` : ''}, next provider:`,
        detail,
      );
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
    call: (timeoutMs: number) => Promise<ProviderCallResult>;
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

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    const remaining =
      typeof deadlineAt === 'number' ? deadlineAt - Date.now() : budget;
    if (remaining <= 0) {
      throw new AgentDeadlineError(
        `Дедлайн запуска исчерпан перед vision-провайдером ${attempt.provider}`,
      );
    }

    const timeoutMs = Math.max(1, Math.min(budget, Math.floor(remaining)));
    const startedAt = Date.now();

    try {
      const result = await attempt.call(timeoutMs);
      const latencyMs = Date.now() - startedAt;
      if (!result.text.trim()) throw new Error('Vision-модель вернула пустой ответ');
      traceLlmAttempt(request, {
        provider: attempt.provider,
        model: attempt.model,
        attempt: index + 1,
        latencyMs,
        status: 'ok',
        usage: result.usage,
      });
      return {
        text: result.text.trim(),
        provider: attempt.provider,
        model: attempt.model,
        ...(result.usage ? { usage: result.usage } : {}),
        latencyMs,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 200) : String(error);
      traceLlmAttempt(request, {
        provider: attempt.provider,
        model: attempt.model,
        attempt: index + 1,
        latencyMs: Date.now() - startedAt,
        status: 'error',
        error: detail,
      });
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
): Promise<{
  value: unknown;
  provider: AgentLlmProvider;
  model?: string;
  usage?: AgentTokenUsage;
  latencyMs?: number;
}> {
  const result = await callAgentText({ temperature: 0.2, ...request });
  return {
    value: extractJsonObject(result.text),
    provider: result.provider,
    ...(result.model ? { model: result.model } : {}),
    ...(result.usage ? { usage: result.usage } : {}),
    ...(typeof result.latencyMs === 'number' ? { latencyMs: result.latencyMs } : {}),
  };
}
