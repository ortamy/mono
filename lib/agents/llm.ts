import { oneLine } from '@/lib/ai-guard';

import {
  classifyLlmFailure,
  isRetryableKind,
  withLlmKind,
  type LlmFailureKind,
} from '@/lib/llm/failures';
import {
  prioritizeAttempts,
  recordProviderFailure,
  recordProviderSuccess,
} from '@/lib/llm/health';
import { recordLlmFailure, recordLlmFallback, recordLlmRecovered } from '@/lib/llm/telemetry';
import { openAiCompatibleTargets, postOpenAiCompatible, type OpenAiCompatibleTarget } from '@/lib/llm/openai-compatible';
import {
  fitsFreeFallback,
  freeFallbackTarget,
  postFreeFallbackChat,
  FREE_FALLBACK_REASON,
  LLM_BALANCE_EXHAUSTED_REASON,
  type FreeFallbackTarget,
} from '@/lib/llm/free-fallback';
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
 * Последняя ступень лёгких задач — бесплатный резерв (`free_fallback`,
 * `lib/llm/free-fallback.ts`). Он включается, только когда платные ключи
 * ответили 401/402/429, и помечает ответ `degraded`: тяжёлые отчёты на него не
 * уходят, а честно ждут баланса (`LlmBalanceExhaustedError` → `pending`).
 *
 * Vibecode — предпоследний платный рубеж на случай, когда кончился баланс у
 * первых двух. Это OpenAI-совместимый шлюз, поэтому тело запроса и разбор
 * ответа общие с OpenRouter/DeepSeek, а отличаются только адрес, ключ и модель.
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
 * Потолок всей текстовой лестницы, если вызывающая сторона не задала свой.
 *
 * Роут запуска агента живёт 300 секунд (`maxDuration`). Шесть ступеней по
 * 60 секунд давали 360 — платформа убивала функцию до записи failed-run, и
 * Watchdog видел «всё чисто». 240 секунд оставляют запас на запись прогона,
 * аудит и ответ, а причина отказа гарантированно доезжает до базы.
 */
const LADDER_BUDGET_MS = 240_000;
/** Vision-лестница короче: две ступени по 90 секунд плюс запас на запись. */
const VISION_LADDER_BUDGET_MS = 180_000;
/** Повтор внутри одной ступени бессмыслен, если на него не осталось времени. */
const RETRY_MIN_REMAINING_MS = 5_000;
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

export type AgentLlmProvider =
  | 'openrouter'
  | 'deepseek'
  | 'openai'
  | 'local'
  | 'vibecode'
  /**
   * Бесплатный резерв (OpenRouter `:free` / Groq / Gemini Free). Отдельный id,
   * чтобы Watchdog не принял успех резерва за здоровье платного провайдера.
   */
  | 'free_fallback';

/** Роль реплики в истории чата — тот же набор, что в OpenAI-контракте. */
export type AgentChatRole = 'system' | 'user' | 'assistant';

/**
 * Одна реплика готовой истории.
 *
 * Отдельный тип, а не строка промпта: история чата — это последовательность
 * ролей, и склеивание её в один `user`-текст ломает и чередование, и смысл
 * («кто это сказал»). Лестница провайдеров получает уже нормализованный массив
 * и не знает, откуда он взялся: одиночный агент или интерактивный чат.
 */
export interface AgentChatMessage {
  role: AgentChatRole;
  content: string;
}

/**
 * Мягкий дедлайн вызывающей стороны.
 *
 * Аутрич запускает несколько модельных вызовов подряд в одном HTTP-запросе
 * админки; без общего дедлайна пять проспектов могли бы занять минуты и
 * упереться в лимит функции. `deadlineAt` — абсолютное время (ms epoch), после
 * которого новые провайдеры не пробуются, а запросу остаётся ровно столько
 * времени, сколько есть до дедлайна.
 *
 * Дедлайн — это класс `timeout`, а не «провал модели»: от него зависит и
 * текст оператору, и решение не повторять запрос.
 */
export class AgentDeadlineError extends Error {
  /** Класс отказа для аудита и телеметрии: дедлайн — не поломка провайдера. */
  readonly kind: LlmFailureKind = 'timeout';
  /** Явный признак для роутов: запуск не уложился, это `timeout`, а не `failed`. */
  readonly deadlineExceeded = true;
  /** Сколько провайдеров успели попробовать до дедлайна. */
  readonly attempts: readonly AgentLlmAttempt[];

  constructor(message = 'Дедлайн запуска исчерпан', attempts: readonly AgentLlmAttempt[] = []) {
    super(message);
    this.name = 'AgentDeadlineError';
    this.attempts = attempts;
  }
}

/**
 * Одна неудачная ступень лестницы — то, что раньше жило только в `console.warn`.
 *
 * Поля выбраны так, чтобы оператор мог принять решение без чтения логов:
 * `provider` — у кого проблема, `status` — HTTP-код, `kind` — биллинг/лимит/
 * ключ/недоступность, `detail` — короткий текст ответа провайдера.
 */
export interface AgentLlmAttempt {
  provider: AgentLlmProvider;
  model: string;
  kind: LlmFailureKind;
  status?: number;
  detail: string;
  latencyMs: number;
  /** Номер ступени, начиная с 1. */
  attempt: number;
}

/** Как ступень выглядит в одной строке сообщения: `openrouter 402 credits`. */
function describeAttempt(attempt: AgentLlmAttempt): string {
  return [attempt.provider, attempt.status, attempt.kind].filter(Boolean).join(' ');
}

/**
 * Ни один провайдер не ответил.
 *
 * До 108-й итерации здесь было безымянное `Error('All LLM providers failed…')`:
 * `failures[]` уходил в консоль, а оператор видел только «проверьте балансы».
 * Теперь причина — часть объекта ошибки: её читают роут (пишет в `agent_runs` и
 * `admin_actions`), трейс и Telegram-эвристика.
 */
export class AgentLlmFailureError extends Error {
  readonly kind = 'all_providers_failed';
  /** Дедлайн не исчерпан: все настроенные ступени реально ответили ошибкой. */
  readonly deadlineExceeded = false;

  constructor(
    readonly attempts: readonly AgentLlmAttempt[],
    prefix = 'All LLM providers failed',
  ) {
    const summary = attempts.map(describeAttempt).join('; ');
    super(summary ? `${prefix}: ${summary}` : `${prefix}.`);
    this.name = 'AgentLlmFailureError';
  }

  /** Провайдеры, до которых дошла лестница, без повторов. */
  get providersTried(): AgentLlmProvider[] {
    return Array.from(new Set(this.attempts.map((attempt) => attempt.provider)));
  }
}

/**
 * Платные провайдеры недоступны, а задача слишком тяжёлая для бесплатной модели.
 *
 * Почему отдельный класс, а не `AgentLlmFailureError`: это не «всё сломалось», а
 * честная деградация. Бесплатный резерв включён и настроен, но отчёт на 1 400+
 * токенов (ТЗ, финансовая модель, Markdown-отчёт роли) при потолке 1 024 токена
 * вернул бы обрезанный мусор — такой результат опаснее явного ожидания.
 * Роут превращает класс в `pending` + `reason: llm_balance_exhausted`, а
 * оператор видит, что нужно пополнить баланс или заменить ключ.
 */
export class LlmBalanceExhaustedError extends Error {
  readonly kind = 'llm_balance_exhausted';
  readonly reason = LLM_BALANCE_EXHAUSTED_REASON;
  /** Работаем не в полную силу: результат не подменён обрезком. */
  readonly degraded = true;
  /** Задача ждёт баланса/ключа; повторять её бессмысленно до пополнения. */
  readonly pending = true;
  readonly deadlineExceeded = false;

  constructor(
    readonly attempts: readonly AgentLlmAttempt[],
    prefix = 'LLM degraded',
  ) {
    const summary = attempts.map(describeAttempt).join('; ');
    super(
      `${prefix}: ${summary || 'платные провайдеры недоступны'}; ` +
        'баланс или ключи платных провайдеров исчерпаны — ' +
        `тяжёлая генерация не подменяется бесплатной моделью (${LLM_BALANCE_EXHAUSTED_REASON})`,
    );
    this.name = 'LlmBalanceExhaustedError';
  }

  /** Провайдеры, до которых дошла лестница, без повторов. */
  get providersTried(): AgentLlmProvider[] {
    return Array.from(new Set(this.attempts.map((attempt) => attempt.provider)));
  }
}

export interface AgentLlmRequest {
  system: string;
  user: string;
  /**
   * Готовая история чата. Если задана и после нормализации не пуста, уходит в
   * модель как есть, а `system`/`user` игнорируются.
   *
   * Зачем поле, а не отдельный вызов провайдера: лестница, повторы, здоровье
   * провайдеров и учёт токенов — общая инфраструктура. Второй транспорт для
   * чата разошёлся бы с ней на первом же новом 402-тексте.
   */
  messages?: readonly AgentChatMessage[];
  /** По умолчанию 0.6 — как у executive-отчётов. Для JSON-планов ниже. */
  temperature?: number;
  maxTokens?: number;
  /**
   * Тяжесть задачи для решения о бесплатном резерве.
   *
   * `auto` (по умолчанию) выводится из `maxTokens`: если запрошено больше
   * потолка резерва (`LLM_FREE_FALLBACK_MAX_TOKENS`, по умолчанию 1 024), это
   * тяжёлая генерация — бесплатная модель её не заменяет. `heavy` запрещает
   * резерв явно (длинный контекст, аналитика), `light` разрешает, но ответ
   * всё равно упирается в потолок.
   */
  weight?: 'light' | 'heavy';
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
  /**
   * Ответ дан бесплатным резервом: платные провайдеры недоступны по
   * балансу/ключу/лимиту. В админке и Watchdog это `degraded`, не «здоровье».
   */
  degraded?: boolean;
  /** Машинная метка источника: `free_fallback` только у бесплатного резерва. */
  source?: 'free_fallback';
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
  messages: Array<{ role: AgentChatRole; content: MessageContent }>;
  temperature: number;
  max_tokens: number;
}

/**
 * Нормализовать историю чата в формат провайдера.
 *
 * `null` — истории нет, и вызывающая сторона осталась на `system`/`user`.
 * Пустые реплики и неизвестные роли отбрасываются: провайдер ответит 400 на
 * одно кривое сообщение, и вся лестница уйдёт в фолбэк из-за опечатки, а не
 * из-за отказа модели.
 */
function chatHistory(request: AgentLlmRequest): ProviderBody['messages'] | null {
  if (!request.messages?.length) return null;

  const messages: ProviderBody['messages'] = [];
  for (const message of request.messages) {
    const role = message?.role;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') continue;
    const content = typeof message.content === 'string' ? message.content : '';
    if (!content.trim()) continue;
    messages.push({ role, content });
  }

  return messages.length > 0 ? messages : null;
}

function body(request: AgentLlmRequest, model: string, imageUrls?: string[]): ProviderBody {
  const history = chatHistory(request);
  const temperature = request.temperature ?? DEFAULT_TEMPERATURE;
  const maxTokens = request.maxTokens ?? DEFAULT_MAX_TOKENS;

  // История и картинки не сочетаются: vision-вызовы идут одиночным промптом.
  // Если пришли оба, приоритет у истории, а картинки игнорируются осознанно —
  // так чат не может случайно отправить скриншот в текстовую модель.
  if (history) {
    return { model, messages: history, temperature, max_tokens: maxTokens };
  }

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
    temperature,
    max_tokens: maxTokens,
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
      'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://getmono.site',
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

/**
 * Бесплатный резерв: последняя ступень лёгких задач.
 *
 * Тело — то же, что у платных OpenAI-совместимых ступеней (`body()` и общий
 * разбор ответа), поэтому чат, текст и JSON работают без отдельного
 * транспорта. Потолок `max_tokens` уже зажат вызывающей стороной: резерв не
 * должен выжигать дневную квоту бесплатного тарифа.
 */
async function callFreeFallbackAgent(
  target: FreeFallbackTarget,
  request: AgentLlmRequest,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<ProviderCallResult> {
  const payload = await postFreeFallbackChat(
    target,
    body(request, target.model) as unknown as Record<string, unknown>,
    timeoutMs,
  );
  return payloadResult(payload);
}

/** Одна ступень лестницы: провайдер, его ключ, модель и конкретный вызов. */
interface ProviderAttempt {
  provider: AgentLlmProvider;
  model: string;
  key: string;
  call: (key: string, timeoutMs: number) => Promise<ProviderCallResult>;
  /**
   * Ступень деградации: ответ ниже качеством, платный провайдер всё ещё
   * сломан. Ставится только бесплатному резерву.
   */
  degraded?: boolean;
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
    /** Ответ дал бесплатный резерв: в таймлайне это `degraded`. */
    degraded?: boolean;
  },
): void {
  if (!request.trace) return;
  const cost = estimateCostUsd(params.model, params.usage);
  const degraded = params.degraded === true;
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
      // Источник и деградация — отдельными полями, а не только в `provider`:
      // дашборд фильтрует `degraded: true`, не зная всех id резервов.
      source: degraded ? FREE_FALLBACK_REASON : null,
      degraded,
      error: params.error ? params.error.slice(0, 300) : null,
    },
  });
}

/** Сколько дополнительных попыток разрешено на retryable-класс. `0` выключает. */
function maxRetriesPerRung(): number {
  const value = Number(process.env.LLM_RETRY_MAX);
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 1;
}

/** Пауза перед повтором: 500 мс, экспонента, небольшой jitter. */
function retryBackoffMs(tryIndex: number): number {
  const configured = Number(process.env.LLM_RETRY_BACKOFF_MS);
  const base = Number.isFinite(configured) && configured >= 0 ? configured : 500;
  const jitter = Math.floor(Math.random() * Math.min(250, Math.max(1, base / 2)));
  return base * 2 ** tryIndex + jitter;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Причина одной строкой для лога: та же лексика, что в аудите. */
function describeFailureReason(kind: LlmFailureKind): string {
  if (kind === 'credits') return 'insufficient balance';
  if (kind === 'rate_limit') return 'rate limited';
  if (kind === 'auth') return 'auth failed';
  return kind;
}

interface LadderOptions {
  request: AgentLlmRequest;
  /** Абсолютный потолок: после него новые попытки не начинаются. */
  deadlineAt: number;
  /** Потолок одной попытки (60 с текст, 90 с зрение). */
  perAttemptBudget: number;
  attempts: readonly ProviderAttempt[];
  /** Текст для 200-ответа без содержимого: у текста и зрения он разный. */
  emptyResponseMessage: string;
  /** Префикс итоговой ошибки: «All LLM providers failed» или «Vision недоступен». */
  failurePrefix: string;
  /**
   * Что делать, если все платные ступени отказали по балансу/ключу/лимиту, а
   * резерв этой задаче не положен (тяжёлая генерация). `degraded` бросает
   * `LlmBalanceExhaustedError` для `pending`, `off` — прежний
   * `AgentLlmFailureError` (резерв выключен или не настроен).
   */
  balancePolicy?: 'degraded' | 'off';
}

/**
 * Пройти лестницу с учётом здоровья провайдеров и повторов.
 *
 * Три правила, которых раньше не было:
 *   • остывающие провайдеры пропускаются (`lib/llm/health.ts`); если остывают
 *     все — пробуем одного, с самым ранним концом паузы, а не падаем с
 *     «ни один ключ не настроен», когда ключи есть;
 *   • 429/408/5xx/пустой ответ повторяются один раз с backoff (`LLM_RETRY_MAX`,
 *     `LLM_RETRY_BACKOFF_MS`), 402/401/403 — никогда: баланс и ключ повтором
 *     не лечатся;
 *   • успех после паузы или серии отказов пишет `llm_provider_recovered`, а
 *     первый успех не у первой ступени — ещё и `llm_fallback`: оператор видит,
 *     кто реально обслужил запрос.
 */
async function runLadder(options: LadderOptions): Promise<{
  text: string;
  provider: AgentLlmProvider;
  model: string;
  usage?: AgentTokenUsage;
  latencyMs: number;
  degraded?: boolean;
  source?: 'free_fallback';
}> {
  const { request, deadlineAt, perAttemptBudget, attempts } = options;
  const ordered = prioritizeAttempts(attempts, Date.now());
  if (ordered.skipped.length > 0) {
    console.info(
      `[agents/llm] cooling down, skipped: ${ordered.skipped.join(', ')}${ordered.lastResort ? ' (last-resort probe)' : ''}`,
    );
  }

  const ladder = ordered.attempts;
  const attemptsMade: AgentLlmAttempt[] = [];
  const maxRetries = maxRetriesPerRung();

  for (const attempt of ladder) {
    for (let tryIndex = 0; ; tryIndex += 1) {
      const remaining = deadlineAt - Date.now();
      if (remaining <= 0) {
        throw new AgentDeadlineError(
          `Дедлайн запуска исчерпан перед провайдером ${attempt.provider}`,
          attemptsMade,
        );
      }

      const timeoutMs = Math.max(1, Math.min(perAttemptBudget, Math.floor(remaining)));
      const startedAt = Date.now();

      try {
        const result = await attempt.call(attempt.key, timeoutMs);
        const latencyMs = Date.now() - startedAt;
        const degraded = attempt.degraded === true;
        if (!result.text.trim()) {
          // Ответ 200 без текста — это `bad_response`, а не «сеть»: оператору
          // важно отличать «провайдер недоступен» от «модель вернула мусор».
          throw withLlmKind(new Error(options.emptyResponseMessage), 'bad_response');
        }
        traceLlmAttempt(request, {
          provider: attempt.provider,
          model: attempt.model,
          attempt: attemptsMade.length + 1,
          latencyMs,
          status: 'ok',
          usage: result.usage,
          degraded,
        });

        const recovery = recordProviderSuccess(attempt.provider);
        if (recovery.recovered) {
          console.info(
            `[agents/llm] ${attempt.provider} recovered after ${recovery.failedBefore} failure(s)`,
          );
          void recordLlmRecovered({
            provider: attempt.provider,
            model: attempt.model,
            channel: 'agents',
            traceId: request.trace?.traceId,
            agentSlug: request.trace?.agentSlug ?? null,
          });
        }
        if (attemptsMade.length > 0) {
          const from = attemptsMade[attemptsMade.length - 1];
          // Повтор той же ступени — не fallback: иначе журнал сообщал бы
          // «deepseek → deepseek» после успешного retry.
          const switched = from.provider !== attempt.provider || from.model !== attempt.model;
          if (switched) {
            void recordLlmFallback({
              from: from.provider,
              to: attempt.provider,
              fromModel: from.model,
              toModel: attempt.model,
              reason: from.kind,
              attempt: attemptsMade.length + 1,
              ...(degraded ? { degraded: true, source: FREE_FALLBACK_REASON } : {}),
              traceId: request.trace?.traceId,
              agentSlug: request.trace?.agentSlug ?? null,
            });
          }
        }
        if (degraded) {
          // Честная строка для оператора: платные сломаны, ответ дал резерв.
          console.warn(
            `[agents/llm] paid providers unavailable — degraded answer by ${attempt.provider} (${attempt.model})`,
          );
        }

        return {
          text: result.text.trim(),
          provider: attempt.provider,
          model: attempt.model,
          ...(result.usage ? { usage: result.usage } : {}),
          latencyMs,
          ...(degraded ? { degraded: true, source: FREE_FALLBACK_REASON } : {}),
        };
      } catch (error) {
        const failure = classifyLlmFailure(error, attempt.provider);
        const latencyMs = Date.now() - startedAt;
        attemptsMade.push({
          provider: attempt.provider,
          model: attempt.model,
          kind: failure.kind,
          ...(failure.status !== undefined ? { status: failure.status } : {}),
          detail: failure.detail,
          latencyMs,
          attempt: attemptsMade.length + 1,
        });

        traceLlmAttempt(request, {
          provider: attempt.provider,
          model: attempt.model,
          attempt: attemptsMade.length,
          latencyMs,
          status: 'error',
          error: failure.detail,
          degraded: attempt.degraded === true,
        });
        recordProviderFailure(attempt.provider, failure.kind);
        void recordLlmFailure({
          provider: attempt.provider,
          model: attempt.model,
          kind: failure.kind,
          ...(failure.status !== undefined ? { status: failure.status } : {}),
          detail: failure.detail,
          attempt: attemptsMade.length,
          channel: 'agents',
          traceId: request.trace?.traceId,
          agentSlug: request.trace?.agentSlug ?? null,
        });

        const reason = describeFailureReason(failure.kind);
        const remainingAfter = deadlineAt - Date.now();
        const canRetry =
          // Бесплатный резерв не повторяем: если 429/401 у бесплатного тарифа,
          // повтор только съест бюджет и дневную квоту — честно отдаём ошибку
          // наверх, как и требует политика фолбэка.
          attempt.degraded !== true &&
          tryIndex < maxRetries &&
          isRetryableKind(failure.kind) &&
          remainingAfter > RETRY_MIN_REMAINING_MS;

        if (!canRetry) {
          console.warn(
            `[agents/llm] ${attempt.provider} ${reason}${failure.status ? ` (${failure.status})` : ''}, next provider:`,
            failure.detail,
          );
          break;
        }

        // Пауза не должна съесть остаток бюджета: оставляем секунду на запись.
        const delay = Math.max(0, Math.min(retryBackoffMs(tryIndex), remainingAfter - 1_000));
        console.warn(
          `[agents/llm] ${attempt.provider} ${reason}${failure.status ? ` (${failure.status})` : ''}, retry in ${delay} ms`,
          failure.detail,
        );
        if (delay > 0) await sleep(delay);
      }
    }
  }

  if (deadlineAt <= Date.now()) {
    throw new AgentDeadlineError(
      'Дедлайн запуска исчерпан во время провайдерской лестницы',
      attemptsMade,
    );
  }

  console.error(
    '[agents/llm] all providers failed:',
    attemptsMade.map((attempt) => `${attempt.provider}: ${attempt.detail}`).join(' | '),
  );

  /**
   * Тяжёлая задача без права на резерв. Отличить «сломалось» от «ждём денег»
   * важно: роут отдаёт `pending` и не ретраит до пополнения. Условие узкое —
   * 401/402/429, а не таймаут/5xx: последние лечатся повтором, первые нет.
   * Если резерв реально пробовали и он упал, отдаём исходную ошибку лестницы:
   * оператор должен видеть, что бесплатная модель тоже недоступна.
   */
  const freeTried = attemptsMade.some((attempt) => attempt.provider === 'free_fallback');
  const balanceOnly =
    attemptsMade.length > 0 &&
    attemptsMade.every(
      (attempt) =>
        attempt.kind === 'credits' || attempt.kind === 'auth' || attempt.kind === 'rate_limit',
    );
  if (options.balancePolicy === 'degraded' && !freeTried && balanceOnly) {
    // Свой префикс, а не `failurePrefix`: «All LLM providers failed» звучало бы
    // как поломка, хотя это ожидание баланса.
    throw new LlmBalanceExhaustedError(attemptsMade);
  }

  throw new AgentLlmFailureError(attemptsMade, options.failurePrefix);
}

/**
 * Сгенерировать текст через первую живую ступень лестницы.
 *
 * Порядок фиксирован: OpenRouter → DeepSeek → дешёвый OpenRouter → OpenAI/
 * Local → Vibecode → free_fallback (только лёгкие задачи). Каждый настроенный
 * провайдер пробуется ровно один раз, без повторов: ошибка одного — повод
 * перейти к следующему, а не упасть сразу.
 * Если не задан ни один ключ, бросаем ошибку конфигурации; если отказали все —
 * `AgentLlmFailureError` со списком ступеней, статусами и классами причин.
 *
 * Почему у лестницы теперь есть бюджет по умолчанию: роут запуска агента живёт
 * 300 секунд, а шесть ступеней по 60 секунд не влезали. Платформа убивала
 * функцию до записи failed-run, и Watchdog видел «всё чисто». `deadlineAt`
 * вызывающей стороны по-прежнему приоритетнее.
 *
 * Роут превратит исключение в 502, а не в пустую карточку.
 */
export async function callAgentText(request: AgentLlmRequest): Promise<AgentLlmResult> {
  const attempts: ProviderAttempt[] = [];
  const deadlineAt =
    typeof request.deadlineAt === 'number' ? request.deadlineAt : Date.now() + LADDER_BUDGET_MS;

  if (deadlineAt <= Date.now()) {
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

  /**
   * Бесплатный резерв — последняя ступень только для лёгких задач.
   *
   * Почему ступень, а не «перехват 402 сразу»: лестница уже гарантирует, что
   * каждый платный ключ попробован ровно один раз, а 401/402/429 не лечатся
   * повтором. Резерв получает управление, когда все платные ответили отказом
   * (или остывают после прошлых отказов), и помечается `degraded`, чтобы
   * Watchdog не счёл успех резерва здоровьем платного провайдера.
   *
   * Почему только лёгкие: `fitsFreeFallback` сравнивает запрошенный `maxTokens`
   * с потолком резерва. Отчёт на 1 400–4 800 токенов обрезать до 1 024 —
   * значит отдать клиенту мусор; такая задача честно уходит в `pending`.
   */
  const freeTarget = freeFallbackTarget();
  const freeAllowed = freeTarget !== null && fitsFreeFallback(request);
  if (freeTarget && freeAllowed) {
    const cappedRequest: AgentLlmRequest = {
      ...request,
      maxTokens: Math.min(request.maxTokens ?? freeTarget.maxTokens, freeTarget.maxTokens),
    };
    attempts.push({
      provider: 'free_fallback',
      model: freeTarget.model,
      key: '',
      degraded: true,
      call: (_key, timeoutMs) => callFreeFallbackAgent(freeTarget, cappedRequest, timeoutMs),
    });
  }

  if (attempts.length === 0) {
    throw new Error(
      'Не настроен ни один LLM-провайдер: нужен OPENROUTER_API_KEY, DEEPSEEK_API_KEY, OPENAI_API_KEY, LOCAL_LLM_BASE_URL, GROQ_API_KEY, GEMINI_API_KEY или VIBECODE_API_KEY',
    );
  }

  return runLadder({
    request,
    deadlineAt,
    perAttemptBudget: request.timeoutMs ?? REQUEST_TIMEOUT_MS,
    attempts,
    emptyResponseMessage: 'Модель вернула пустой ответ',
    failurePrefix: 'All LLM providers failed',
    // Резерв настроен, но задача тяжёлая: это деградация (`pending`), а не
    // обычный провал. Когда резерв выключен/не настроен — прежнее поведение.
    balancePolicy: freeTarget && !freeAllowed ? 'degraded' : 'off',
  });
}

/**
 * Запрос чата: та же лестница, но вместо пары `system`/`user` — история.
 *
 * `Omit` не случаен: держать в типе одновременно обязательные `system`/`user`
 * и `messages` значило бы разрешать противоречивый запрос, где непонятно, что
 * именно уйдёт в модель. Здесь история — единственный вход.
 */
export type AgentChatRequest = Omit<AgentLlmRequest, 'system' | 'user'> & {
  messages: readonly AgentChatMessage[];
};

/**
 * Сгенерировать ответ на историю чата через общую лестницу провайдеров.
 *
 * Отдельная функция, а не флаг у `callAgentText`, чтобы у чата был один
 * очевидный вход и не появлялось «почти пустых» `system`/`user` у вызывающих.
 * Повторы, здоровье провайдеров, дедлайн и учёт токенов — те же, что у агентов:
 * второй транспорт для чата разошёлся бы с лестницей на первом новом 402.
 */
export async function callAgentChat(request: AgentChatRequest): Promise<AgentLlmResult> {
  const hasContent = request.messages.some(
    (message) => typeof message?.content === 'string' && message.content.trim().length > 0,
  );
  if (!hasContent) {
    throw new Error('Пустая история чата: нечего отправлять в модель');
  }

  return callAgentText({ ...request, system: '', user: '' });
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

  const deadlineAt =
    typeof request.deadlineAt === 'number'
      ? request.deadlineAt
      : Date.now() + VISION_LADDER_BUDGET_MS;

  if (deadlineAt <= Date.now()) {
    throw new AgentDeadlineError('Дедлайн запуска исчерпан до вызова vision-модели');
  }

  const attempts: ProviderAttempt[] = [];

  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (openRouterKey) {
    const model = OPENROUTER_VISION_MODEL;
    attempts.push({
      provider: 'openrouter',
      model,
      key: '',
      call: (_key, timeoutMs) =>
        callOpenRouter(request, openRouterKey, { model, imageUrls: images, timeoutMs }),
    });
  }

  const vibecodeKey = process.env.VIBECODE_API_KEY;
  if (vibecodeKey) {
    const model = vibecodeVisionModel();
    attempts.push({
      provider: 'vibecode',
      model,
      key: '',
      call: (_key, timeoutMs) =>
        callVibecode(request, vibecodeKey, timeoutMs, { model, imageUrls: images }),
    });
  }

  if (attempts.length === 0) {
    throw new Error(
      'Для визуального аудита нужен OPENROUTER_API_KEY или VIBECODE_API_KEY',
    );
  }

  return runLadder({
    request,
    deadlineAt,
    perAttemptBudget: request.timeoutMs ?? VISION_REQUEST_TIMEOUT_MS,
    attempts,
    emptyResponseMessage: 'Vision-модель вернула пустой ответ',
    failurePrefix: 'Vision недоступен',
  });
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
  degraded?: boolean;
  source?: 'free_fallback';
}> {
  const result = await callAgentText({ temperature: 0.2, ...request });
  return {
    value: extractJsonObject(result.text),
    provider: result.provider,
    ...(result.model ? { model: result.model } : {}),
    ...(result.usage ? { usage: result.usage } : {}),
    ...(typeof result.latencyMs === 'number' ? { latencyMs: result.latencyMs } : {}),
    ...(result.degraded ? { degraded: true, source: FREE_FALLBACK_REASON } : {}),
  };
}
