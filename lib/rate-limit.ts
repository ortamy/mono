/**
 * Мягкое ограничение частоты запросов в памяти процесса.
 *
 * Логика перенесена из app/api/lead/route.ts: там счётчик живёт прямо в роуте,
 * но теперь он нужен ещё и виджету, поэтому вынесен в общий модуль. Хранилище —
 * обычная Map в памяти инстанса: на serverless (Vercel) лимит нестабилен между
 * инстансами, и для прод-нагрузки нужен внешний стор (Redis/Upstash). Задача
 * сейчас другая — не дать одному api_key выжечь бюджет OpenAI, и для этого
 * внутрипроцессного окна достаточно.
 *
 * Ключ собирает вызывающая сторона (например, `api_key + IP`), потому что
 * только она знает, что именно ограничивать.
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
  /** Момент, когда истечёт самое старое событие окна (epoch ms). */
  resetAt: number
}

const buckets = new Map<string, number[]>()

/**
 * Верхняя граница числа ключей. Без неё карта растёт от каждого нового IP:
 * при переборе api_key это готовый способ уронить процесс по памяти.
 */
const MAX_BUCKETS = 5000

/**
 * Учитывает попытку и сообщает, укладывается ли она в лимит.
 *
 * Отклонённые запросы тоже записываются в окно: иначе клиент, который долбит
 * эндпоинт, сразу после истечения окна получил бы новый полный лимит, и
 * «шторм» не затухал бы. Побочный эффект — при непрерывном переборе окно не
 * пустеет, но ключ включает IP, так что честные пользователи не страдают.
 */
export function checkRateLimit(key: string, options: RateLimitOptions): RateLimitResult {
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
 * Сбрасывает счётчики: нужен тестам и ручной проверке лимита, чтобы окно
 * одного прогона не влияло на следующий.
 */
export function resetRateLimit(key?: string): void {
  if (typeof key === 'string') {
    buckets.delete(key)
    return
  }
  buckets.clear()
}
