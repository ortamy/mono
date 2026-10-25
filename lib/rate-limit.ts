import { serviceClient } from '@/lib/store/supabase'

/**
 * Ограничение частоты запросов.
 *
 * Основное хранилище — Supabase (`rate_limits` + атомарная RPC
 * `consume_rate_limit`, миграция 005). Оно общее для всех инстансов Render и
 * переживает рестарт, поэтому лимит не умножается на число процессов.
 *
 * Если Supabase не настроен или RPC ещё не создана, падаем в Map процесса:
 * чат и формы должны продолжать работать. Это fail-safe, а не fail-open —
 * внутрипроцессный лимит всё равно действует, просто не делится между
 * инстансами. Ошибка RPC кэшируется на минуту, чтобы не платить сетевым
 * запросом на каждом сообщении до применения миграции.
 */

export interface RateLimitOptions {
  /** Длина окна в миллисекундах. */
  windowMs: number
  /** Максимум запросов в окне. */
  max: number
}

export interface RateLimitResult {
  /** true — лимит исчерпан, запрос надо отклонить. */
  limited: boolean
  limit: number
  /** Сколько запросов ещё поместится в текущее окно. */
  remaining: number
  /** Через сколько секунд освободится место — значение для заголовка Retry-After. */
  retryAfter: number
  /** Момент, когда истечёт окно (epoch ms). */
  resetAt: number
}

const buckets = new Map<string, number[]>()

/**
 * Верхняя граница числа ключей. Без неё карта растёт от каждого нового IP:
 * при переборе api_key это готовый способ уронить процесс по памяти.
 */
const MAX_BUCKETS = 5000

/** Пауза после ошибки Supabase: не долбить RPC на каждом запросе. */
const SHARED_COOLDOWN_MS = 60_000
let sharedCooldownUntil = 0
let lastSharedWarnAt = 0

type SharedRateRow = {
  limited?: unknown
  remaining?: unknown
  retry_after?: unknown
  reset_at?: unknown
}

/**
 * Общий лимит через Supabase. `null` — использовать память.
 *
 * RPC вызывается с service_role, поэтому RLS таблицы не мешает; сама функция
 * security definer и доступна только service_role.
 */
async function sharedRateLimit(
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitResult | null> {
  if (Date.now() < sharedCooldownUntil) return null

  const client = serviceClient()
  if (!client) return null

  const { data, error } = await client
    .rpc('consume_rate_limit', {
      p_bucket: key,
      p_window_seconds: Math.max(1, Math.ceil(options.windowMs / 1000)),
      p_max: options.max,
    })
    // Лимит не должен задерживать форму, если БД недоступна: 1.5 с и fallback.
    .abortSignal(AbortSignal.timeout(1500))

  if (error) {
    sharedCooldownUntil = Date.now() + SHARED_COOLDOWN_MS
    if (Date.now() - lastSharedWarnAt > SHARED_COOLDOWN_MS) {
      lastSharedWarnAt = Date.now()
      console.warn(
        '[rate-limit] shared store unavailable, memory fallback:',
        error.message,
        '— выполните supabase/migrations/005_rate_limits.sql',
      )
    }
    return null
  }

  const row = (Array.isArray(data) ? data[0] : data) as SharedRateRow | null
  if (!row || typeof row.limited !== 'boolean') {
    sharedCooldownUntil = Date.now() + SHARED_COOLDOWN_MS
    return null
  }

  const resetAt = typeof row.reset_at === 'string' ? Date.parse(row.reset_at) : Number.NaN

  return {
    limited: row.limited,
    limit: options.max,
    remaining: typeof row.remaining === 'number' ? row.remaining : 0,
    retryAfter: typeof row.retry_after === 'number' ? row.retry_after : 1,
    resetAt: Number.isFinite(resetAt) ? resetAt : Date.now() + options.windowMs,
  }
}

/**
 * Внутрипроцессный fallback. Логика прежняя: отклонённые запросы тоже
 * записываются в окно, иначе «шторм» не затухал бы.
 */
function memoryRateLimit(key: string, options: RateLimitOptions): RateLimitResult {
  const { windowMs, max } = options
  const now = Date.now()

  // filter вместо for...of: проект компилируется под ES5, где обход Map
  // итератором требует downlevelIteration и не собирается.
  const recent = (buckets.get(key) ?? []).filter((time) => now - time < windowMs)
  recent.push(now)
  buckets.set(key, recent)

  // Периодически подчищаем протухшие записи, чтобы карта не росла бесконечно.
  if (buckets.size > MAX_BUCKETS) {
    buckets.forEach((times, bucketKey) => {
      const fresh = times.some((time) => now - time < windowMs)
      if (!fresh) buckets.delete(bucketKey)
    })
  }

  // После push в окне ровно столько событий, сколько запросов пришло.
  const limited = recent.length > max
  const oldest = recent[0]
  const resetAt = oldest + windowMs

  return {
    limited,
    limit: max,
    remaining: Math.max(0, max - recent.length),
    retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    resetAt,
  }
}

/**
 * Учитывает попытку и сообщает, укладывается ли она в лимит.
 *
 * Асинхронная, потому что общий счётчик живёт в Supabase. Ключ собирает
 * вызывающая сторона (например, `chat:api_key:ip`), потому что только она
 * знает, что именно ограничивать.
 */
export async function checkRateLimit(
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const shared = await sharedRateLimit(key, options)
  return shared ?? memoryRateLimit(key, options)
}

/**
 * Сбрасывает внутрипроцессные счётчики: нужен тестам и ручной проверке лимита.
 * Общий счётчик в Supabase сбрасывается SQL-ом (delete from rate_limits ...).
 */
export function resetRateLimit(key?: string): void {
  if (typeof key === 'string') {
    buckets.delete(key)
    return
  }
  buckets.clear()
}
