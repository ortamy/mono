/**
 * Автоматический бесплатный LLM-резерв (free-tier fallback).
 *
 * Зачем модуль: когда у платных ключей кончился баланс (402), ключ отозван
 * (401) или провайдер режет частоту (429), лёгкие задачи — чат виджета,
 * классификация, короткие черновики — не должны молча падать. Локальные веса
 * в контейнере Fly.io не разворачиваем (размер образа и память машины), поэтому
 * резерв — внешний OpenAI-совместимый эндпоинт с бесплатной моделью.
 *
 * Приоритет провайдеров (первый настроенный побеждает):
 *   1. OpenRouter `:free` — агрегатор уже интегрирован, ключ `OPENROUTER_API_KEY`
 *      обычно тот же, что у платной лестницы, отдельный аккаунт не нужен;
 *   2. Groq — `GROQ_API_KEY`, OpenAI-совместимый `/openai/v1`;
 *   3. Gemini Free API — `GEMINI_API_KEY`, OpenAI-совместимый `/v1beta/openai`.
 *
 * Почему бесплатный резерв — отдельный провайдер (`free_fallback`), а не ещё
 * одна модель OpenRouter: Watchdog считает «последний успех» по провайдеру в
 * `agent_runs`. Если бы ответ бесплатной модели писался как успех OpenRouter,
 * он затёр бы предупреждение «платный OpenRouter мёртв» и оператор не узнал
 * бы, что платная лестница деградировала. Отдельный id оставляет платного
 * провайдера в статусе `down`, а резерв — видимым (`ok`/`degraded`).
 *
 * Тяжесть задачи решает вызывающая сторона: модуль только даёт цель и потолок
 * токенов. Политику «лёгкое — на резерв, тяжёлое — честный отказ» держат
 * `lib/agents/llm.ts` и `lib/widget-agent.ts`.
 */

import type { LlmProviderId } from './failures';

/** Id резерва в журналах, трейсах и `agent_runs`. */
export const FREE_FALLBACK_PROVIDER_ID = 'free_fallback' as const;

/** Причина в аудите: ответ дан бесплатным резервом, а не платной моделью. */
export const FREE_FALLBACK_REASON = 'free_fallback' as const;

/**
 * Причина отказа тяжёлой генерации: платные провайдеры недоступны, а обрезать
 * отчёт под потолок бесплатной модели нельзя. Роут превращает её в `pending`.
 */
export const LLM_BALANCE_EXHAUSTED_REASON = 'llm_balance_exhausted' as const;

export type FreeFallbackUpstream = 'openrouter' | 'groq' | 'gemini';

export interface FreeFallbackTarget {
  provider: typeof FREE_FALLBACK_PROVIDER_ID;
  /** Через кого идёт бесплатный вызов: для логов и диагностики. */
  upstream: FreeFallbackUpstream;
  /** Человеческое имя для текста ошибки: «Free fallback (OpenRouter) 429: …». */
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Жёсткий потолок ответа: `max_tokens` запроса не может быть больше. */
  maxTokens: number;
}

/**
 * Бесплатная модель OpenRouter по умолчанию.
 *
 * Проверено живым запросом 13.12.2026: отвечает за ~7 с на 1024 токена, отдаёт
 * обычный `content` (не только reasoning), поддерживает tools и стоит $0.
 *
 * Раньше здесь был `meta-llama/llama-3.3-70b-instruct:free` — OpenRouter убрал
 * его из каталога, и весь бесплатный резерв молча перестал работать: платные
 * ключи отвечали 402/401, а последняя ступень падала на «модель не найдена».
 * Поэтому дефолт обязан быть моделью из живого каталога, а не из памяти.
 */
export const FREE_FALLBACK_DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning:free';

/**
 * Потолок ответа бесплатной модели. Не «на всякий случай побольше»: у
 * бесплатных тарифов дневная квота, и длинный ответ выжигает её за десяток
 * реплик. Лёгкой задаче 1024 токенов хватает; тяжёлая на резерв не идёт.
 */
export const FREE_FALLBACK_DEFAULT_MAX_TOKENS = 1024;

/** Гигиенический максимум: env не должен включать отчёт на 32k токенов. */
const FREE_FALLBACK_HARD_MAX_TOKENS = 8_192;

const OPENROUTER_DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
const GROQ_DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
const GEMINI_DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const GROQ_DEFAULT_MODEL = 'llama-3.3-70b-versatile';
const GEMINI_DEFAULT_MODEL = 'gemini-2.0-flash';

function trimBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Явно выключить резерв можно `0/false/no/off`. Любое другое значение —
 * «включён, если есть ключ»: пустая переменная не должна внезапно ломать
 * фолбэк на проде, где её просто забыли добавить.
 */
function enabledByEnv(): boolean {
  const raw = process.env.LLM_FREE_FALLBACK_ENABLED?.trim().toLowerCase();
  if (!raw) return true;
  return !['0', 'false', 'no', 'off'].includes(raw);
}

/** Потолок ответа резерва. Читается при вызове: тесты подменяют env. */
export function freeFallbackMaxTokens(): number {
  const parsed = Number(process.env.LLM_FREE_FALLBACK_MAX_TOKENS);
  if (!Number.isFinite(parsed) || parsed <= 0) return FREE_FALLBACK_DEFAULT_MAX_TOKENS;
  return Math.min(Math.trunc(parsed), FREE_FALLBACK_HARD_MAX_TOKENS);
}

/**
 * Настроенная цель резерва или `null`, если резерв выключен/нет ключа.
 *
 * Модель задаётся `LLM_FREE_FALLBACK_MODEL` для всех провайдеров; без неё у
 * каждого свой дефолт (у OpenRouter — `:free` тег, у Groq/Gemini — их
 * бесплатные модели). Адрес можно переопределить `*_BASE_URL` — это нужно
 * тестам и прокси, не боевому деплою.
 */
export function freeFallbackTarget(): FreeFallbackTarget | null {
  if (!enabledByEnv()) return null;

  const modelOverride = process.env.LLM_FREE_FALLBACK_MODEL?.trim();
  const maxTokens = freeFallbackMaxTokens();

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return {
      provider: FREE_FALLBACK_PROVIDER_ID,
      upstream: 'openrouter',
      label: 'Free fallback (OpenRouter)',
      baseUrl: trimBaseUrl(
        process.env.OPENROUTER_BASE_URL?.trim() || OPENROUTER_DEFAULT_BASE_URL,
      ),
      apiKey: openRouterKey,
      model: modelOverride || FREE_FALLBACK_DEFAULT_MODEL,
      maxTokens,
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      provider: FREE_FALLBACK_PROVIDER_ID,
      upstream: 'groq',
      label: 'Free fallback (Groq)',
      baseUrl: trimBaseUrl(process.env.GROQ_BASE_URL?.trim() || GROQ_DEFAULT_BASE_URL),
      apiKey: groqKey,
      model: modelOverride || GROQ_DEFAULT_MODEL,
      maxTokens,
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: FREE_FALLBACK_PROVIDER_ID,
      upstream: 'gemini',
      label: 'Free fallback (Gemini)',
      baseUrl: trimBaseUrl(
        process.env.GEMINI_BASE_URL?.trim() || GEMINI_DEFAULT_BASE_URL,
      ),
      apiKey: geminiKey,
      model: modelOverride || GEMINI_DEFAULT_MODEL,
      maxTokens,
    };
  }

  return null;
}

/** Есть ли вообще цель: без ключа резерв выключен, поведение прежнее. */
export function freeFallbackAvailable(): boolean {
  return freeFallbackTarget() !== null;
}

/**
 * Влезает ли задача в бесплатный резерв по потолку ответа.
 *
 * Порог не «магическое число», а тот же `LLM_FREE_FALLBACK_MAX_TOKENS`, которым
 * ограничивается ответ: если роль просит 1400 токенов отчёта, обрезка до 1024
 * дала бы не отчёт, а мусор — такую задачу резерву не отдаём.
 *
 * `weight` — явное намерение вызывающей стороны. `heavy` запрещает резерв даже
 * при коротком ответе (длинный контекст, аналитика); `light` разрешает, но
 * ответ всё равно упирается в потолок. `auto` (по умолчанию) — по `maxTokens`.
 */
export function fitsFreeFallback(input: {
  maxTokens?: number;
  weight?: 'light' | 'heavy';
}): boolean {
  if (input.weight === 'heavy') return false;
  if (input.weight === 'light') return true;
  const requested = input.maxTokens ?? FREE_FALLBACK_DEFAULT_MAX_TOKENS;
  return requested <= freeFallbackMaxTokens();
}

/**
 * Один POST в OpenAI-совместимый `/chat/completions` бесплатного провайдера.
 *
 * Тело собирает вызывающая сторона: у агентов это текст/история, у виджета —
 * ещё и `tools`. Error несёт HTTP-статус полем и в префиксе, чтобы общий
 * классификатор (`classifyLlmFailure`) разложил 401/402/429 без догадок по
 * тексту. Ошибку не глотаем: решение «идти дальше или честно упасть» — наверху.
 */
export async function postFreeFallbackChat(
  target: FreeFallbackTarget,
  body: Record<string, unknown>,
  timeoutMs = 30_000,
): Promise<unknown> {
  const response = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${target.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(
      `${target.label} ${response.status}: ${text.slice(0, 300)}`,
    ) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  return response.json();
}

/** Тип провайдера-резерва для проверок в вызывающем коде. */
export type FreeFallbackProviderId = typeof FREE_FALLBACK_PROVIDER_ID;

/** Узкий type-guard: ответ пришёл от бесплатного резерва. */
export function isFreeFallbackProvider(provider: LlmProviderId): boolean {
  return provider === FREE_FALLBACK_PROVIDER_ID;
}
