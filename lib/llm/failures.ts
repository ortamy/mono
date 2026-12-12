/**
 * Единая таксономия отказов LLM.
 *
 * Зачем отдельный модуль: до него классификация существовала трижды —
 * в виджете (`classifyLlmFailure`), в корпусе ошибок системного доктора
 * (`classifyError` → `provider_balance|auth|rate_limit|unavailable`) и
 * внутри лестницы агентов, где `reason` считался только для строки консоли
 * и терялся. Три копии неизбежно расходятся, а от класса отказа зависит
 * и текст для оператора, и решение «повторять или идти к следующему
 * провайдеру», и запись в `admin_actions`.
 *
 * Правила:
 *   • модуль чистый: без `node:fs`, без сети, без импортов из админки —
 *     его можно читать и из серверного кода, и из тестов без окружения;
 *   • `provider` выводится из префикса сообщения («DeepSeek 402: …»),
 *     потому что прямой `fetch` не кладёт HTTP-статус в поле ошибки;
 *   • если провайдер неизвестен, по умолчанию возвращается `openrouter`:
 *     так вёл себя виджет до выноса модуля, и менять это значило бы
 *     переписать историю уже разобранных инцидентов.
 */

/**
 * Провайдеры лестницы. Совпадает с `AgentLlmProvider` и `LlmProvider`.
 *
 * `free_fallback` — отдельный id, а не «OpenRouter с `:free`-моделью»:
 * Watchdog считает последний успех по провайдеру в `agent_runs`, и ответ
 * бесплатной модели, записанный как успех OpenRouter, затёр бы предупреждение
 * о мёртвом платном ключе. Отдельный id держит платного провайдера в `down`,
 * а резерв видимым (`ok`/`degraded`).
 */
export const LLM_PROVIDER_IDS = [
  'openrouter',
  'deepseek',
  'openai',
  'local',
  'vibecode',
  'free_fallback',
] as const;

export type LlmProviderId = (typeof LLM_PROVIDER_IDS)[number];

/**
 * Класс отказа. Ключи стабильные и английские: по ним группируются события,
 * а человеческая подпись — только для текста сообщения и UI.
 */
export type LlmFailureKind =
  | 'credits'
  | 'rate_limit'
  | 'auth'
  | 'unavailable'
  /** Мягкий дедлайн лестницы или таймаут одного провайдера. */
  | 'timeout'
  /** Провайдер ответил, но контракт нарушен: нет `choices`, пустой текст, не JSON. */
  | 'bad_response'
  /** Ни один ключ не настроен — это конфиг, а не поломка провайдера. */
  | 'unconfigured'
  | 'unknown';

export interface LlmFailure {
  /** Кто ответил ошибкой. Без префикса — `openrouter` (историческое поведение). */
  provider: LlmProviderId;
  kind: LlmFailureKind;
  /** HTTP-статус, если провайдер его прислал (полем или текстом). */
  status?: number;
  /** Короткий текст ошибки без стека: уходит в лог, аудит и трейс. */
  detail: string;
}

/** Человеческие подписи провайдеров: в сообщении оператору нужны имена, не id. */
export const LLM_PROVIDER_LABELS: Record<LlmProviderId, string> = {
  openrouter: 'OpenRouter',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  local: 'Local',
  vibecode: 'Vibecode',
  // Не «OpenRouter»: резерв может идти через Groq/Gemini. Оператор должен
  // видеть, что запрос обслужила бесплатная модель, а не платный контракт.
  free_fallback: 'Free fallback',
};

const DETAIL_LIMIT = 300;

/** Ошибка, которая уже несёт класс отказа: не переклассифицируем её по тексту. */
export interface KindedError extends Error {
  llmKind?: LlmFailureKind;
}

/**
 * Статус из ошибки: поле `status` (OpenAI SDK, наш `postOpenAiCompatible`)
 * или код ответа в тексте («DeepSeek 402: …»).
 *
 * Регэксп щадит от ложных срабатываний: `1500` не даст `500` из-за границы
 * слова, а `2026` не является 2xx/5xx.
 */
export function httpStatusOf(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    const match = /\b([45]\d{2})\b/.exec(String(error));
    return match ? Number(match[1]) : undefined;
  }
  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number' && status >= 400 && status <= 599) return status;
  const detail = error instanceof Error ? error.message : String(error);
  const match = /\b([45]\d{2})\b/.exec(detail);
  return match ? Number(match[1]) : undefined;
}

/** Провайдер по префиксу сообщения нашего транспорта: `OpenAI 402: …`. */
export function providerFromMessage(detail: string): LlmProviderId {
  if (/^Vibecode\b/.test(detail)) return 'vibecode';
  if (/^OpenAI\b/.test(detail)) return 'openai';
  if (/^Local\b/.test(detail)) return 'local';
  if (/^DeepSeek\b/.test(detail)) return 'deepseek';
  if (/^OpenRouter\b/.test(detail)) return 'openrouter';
  // `postFreeFallbackChat` называет цель «Free fallback (OpenRouter|Groq|Gemini)»:
  // без этой ветки ошибка резерва приписывалась бы платному OpenRouter.
  if (/^Free fallback\b/.test(detail)) return 'free_fallback';
  return 'openrouter';
}

/** Схлопнуть текст в одну строку и вырезать идентификаторы запроса. */
export function normalizeLlmDetail(value: unknown, limit = DETAIL_LIMIT): string {
  const raw = value instanceof Error ? value.message : String(value);
  const collapsed = raw
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
    .replace(/\b(request[_-]?id|trace[_-]?id|session[_-]?id)[:=]\s*[^\s,}]+/gi, '$1=<id>')
    .replace(/\b[0-9a-f]{16,}\b/gi, '<id>')
    .replace(/\s+/g, ' ')
    .trim();
  return collapsed.slice(0, limit);
}

/**
 * Баланс/кредиты, а не «модель сломалась».
 *
 * 402 — основной сигнал; текст нужен, потому что прямой `fetch` DeepSeek
 * не кладёт статус в поле. Перенесено из `openai-compatible.ts` без
 * изменения семантики: на него завязан виджет (`widget-agent.ts`).
 */
export function isBalanceFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return /\b402\b|insufficient balance|out of credits|no credits|payment required/i.test(
      String(error),
    );
  }
  const status = (error as { status?: unknown }).status;
  if (status === 402) return true;
  const detail = error instanceof Error ? error.message : String(error);
  return /\b402\b|insufficient (balance|credits|funds)|out of credits|no credits|payment required/i.test(
    detail,
  );
}

/** Повторять ли тот же запрос к тому же провайдеру. 402/401 не лечатся повтором. */
export function isRetryableKind(kind: LlmFailureKind): boolean {
  return kind === 'rate_limit' || kind === 'unavailable' || kind === 'bad_response';
}

/**
 * Разложить отказ на класс для журнала и для решения о переходе дальше.
 *
 * Порядок важен: 402 приходит вместе с `Insufficient`, а 429 — вместе со
 * словом `provider`; исходное поле/код побеждает текстовые догадки.
 * `llmKind`, выставленный вызывающей стороной (пустой ответ модели,
 * исчерпанный дедлайн), уважается: это уже готовый факт, а не догадка.
 */
export function classifyLlmFailure(error: unknown, provider?: LlmProviderId): LlmFailure {
  const detail = normalizeLlmDetail(error);
  const explicit =
    error && typeof error === 'object'
      ? (error as KindedError).llmKind
      : undefined;
  const status = httpStatusOf(error);
  const failedProvider = provider ?? providerFromMessage(detail);

  if (explicit) return { provider: failedProvider, kind: explicit, ...(status ? { status } : {}), detail };

  let kind: LlmFailureKind = 'unknown';
  if (
    status === 402 ||
    /insufficient (balance|credits|funds)|payment required|requires more credits|no credits|out of credits|max_tokens|prompt tokens limit|budget/i.test(
      detail,
    )
  ) {
    kind = 'credits';
  } else if (status === 429 || /rate.?limit|too many requests|quota/i.test(detail)) {
    kind = 'rate_limit';
  } else if (
    status === 401 ||
    status === 403 ||
    /unauthor|invalid.*api.?key|incorrect api key|forbidden/i.test(detail)
  ) {
    kind = 'auth';
  } else if (status === 408 || /timeout|timed out|etimedout|deadline|дедлайн|таймаут/i.test(detail)) {
    kind = 'timeout';
  } else if (
    (status !== undefined && status >= 500) ||
    /bad gateway|upstream|econn|enotfound|fetch failed|socket hang up|service unavailable|overloaded/i.test(
      detail,
    )
  ) {
    kind = 'unavailable';
  }

  return { provider: failedProvider, kind, ...(status !== undefined ? { status } : {}), detail };
}

/** Ошибка с явным классом: так помечают пустой ответ модели и дедлайн. */
export function withLlmKind<T extends Error>(error: T, kind: LlmFailureKind): T {
  (error as KindedError).llmKind = kind;
  return error;
}

/** Что записываем в `admin_actions` рядом с текстом ошибки. */
export interface LlmFailureDetails {
  provider?: LlmProviderId;
  kind?: LlmFailureKind;
  status?: number;
  /** Все ступени, до которых дошла лестница: оператору видно охват отказа. */
  providersTried?: LlmProviderId[];
  /**
   * Деградация, а не поломка: система работает на бесплатном резерве или
   * честно ждёт пополнения баланса. В UI это `degraded`/`pending`, не «упало».
   */
  degraded?: boolean;
  /** Машинная причина деградации; сейчас единственная — `llm_balance_exhausted`. */
  reason?: 'llm_balance_exhausted';
}

/**
 * Детали отказа для аудита — без импорта лестницы агентов.
 *
 * Роуты ловят разные ошибки: `AgentLlmFailureError` (есть `attempts`),
 * `AgentDeadlineError` (`deadlineExceeded`), конфиг-ошибка, произвольный
 * `Error` от провайдера. Разбираем по форме, а не по классу, чтобы модуль
 * оставался чистым и не тянул за собой `node:fs` через `llm.ts`.
 */
export function llmFailureDetails(error: unknown): LlmFailureDetails {
  const extended = error as
    | { degraded?: unknown; reason?: unknown }
    | null
    | undefined;
  const degraded = extended?.degraded === true;
  const reason =
    extended?.reason === 'llm_balance_exhausted' ? ('llm_balance_exhausted' as const) : undefined;
  const degradation: Pick<LlmFailureDetails, 'degraded' | 'reason'> = {
    ...(degraded ? { degraded: true } : {}),
    ...(reason ? { reason } : {}),
  };

  const attempts = (error as { attempts?: unknown } | null)?.attempts;
  if (Array.isArray(attempts) && attempts.length > 0) {
    const rows = attempts as Array<{
      provider?: LlmProviderId;
      kind?: LlmFailureKind;
      status?: number;
    }>;
    const first = rows[0];
    const tried = Array.from(
      new Set(rows.map((row) => row.provider).filter((value): value is LlmProviderId => Boolean(value))),
    );
    return {
      ...(first.provider ? { provider: first.provider } : {}),
      ...(first.kind ? { kind: first.kind } : {}),
      ...(typeof first.status === 'number' ? { status: first.status } : {}),
      ...(tried.length > 0 ? { providersTried: tried } : {}),
      ...degradation,
    };
  }

  const deadline = error as { deadlineExceeded?: unknown; kind?: unknown } | null;
  if (deadline?.deadlineExceeded === true || deadline?.kind === 'timeout') {
    return { kind: 'timeout', ...degradation };
  }

  const failure = classifyLlmFailure(error);
  return failure.kind === 'unknown'
    ? { ...degradation }
    : {
        provider: failure.provider,
        kind: failure.kind,
        ...(typeof failure.status === 'number' ? { status: failure.status } : {}),
        ...degradation,
      };
}
