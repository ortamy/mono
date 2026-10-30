/**
 * Бронь: короткая ссылка-код и ключ идемпотентности.
 *
 * Зачем отдельный модуль:
 *   - reference печатается на pass, уходит в Telegram и хранится в
 *     landing_leads.payload; формат должен быть один, а не «что придумал роут»;
 *   - idempotency_key приходит из виджета при подтверждении canvas. Сервер
 *     проверяет его формат и использует как единственный ключ дедупликации
 *     повторной отправки;
 *   - оба значения должны быть короткими и безопасными для текста/QR, без
 *     телефона, имени и прочей PII.
 *
 * Модуль серверный: `node:crypto` не должен попасть в клиентский бандл.
 */

import { randomBytes, randomUUID } from 'node:crypto'

/** Без похожих символов I/O/0/1: код читают и набирают руками. */
const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const REFERENCE_SUFFIX_LENGTH = 5
const IDEMPOTENCY_RE = /^[A-Za-z0-9_-]{8,64}$/
const REFERENCE_RE = /^[A-Z]{2,4}-[A-HJ-NP-Z2-9]{4,8}$/

/** Ключ идемпотентности из виджета: только безопасный алфавит и длина. */
export function normalizeIdempotencyKey(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const key = value.trim()
  return IDEMPOTENCY_RE.test(key) ? key : null
}

/** Серверный ключ для сценариев, где виджет не прислал свой (tool-call). */
export function createIdempotencyKey(): string {
  return randomUUID()
}

/** Совпадает ли строка с форматом reference (для тестов и защиты от подделки). */
export function isBookingReference(value: unknown): value is string {
  return typeof value === 'string' && REFERENCE_RE.test(value)
}

/**
 * Префикс из названия компании: «Dental House» → DH, «Vera Boutique Hotel» →
 * VB, «mono.» → MO. Одна буква дополняется K, пустое имя — BK.
 */
export function bookingPrefix(clientName: string): string {
  const name = String(clientName || '').trim()
  const words = name.split(/\s+/).filter(Boolean)

  const initials = words
    .map((word) => word.replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase())
    .filter(Boolean)
    .join('')
    .slice(0, 2)

  if (initials.length >= 2) return initials

  // Одно слово — берём первые две буквы («mono.» → MO, «Dental» → DE), а не
  // первую букву + K: это читается как код, а не как обрезанное слово.
  const compact = name.replace(/[^A-Za-z]/g, '').toUpperCase()
  if (words.length === 1) {
    const two = compact.slice(0, 2)
    if (two.length === 2) return two
    if (two.length === 1) return `${two}K`
    return 'BK'
  }

  if (initials.length === 1) return `${initials}K`
  return 'BK'
}

/**
 * Reference из готовой энтропии. Отдельная функция нужна тестам: с
 * `randomBytes` результат не воспроизводится.
 */
export function referenceFromEntropy(clientName: string, bytes: Uint8Array): string {
  const prefix = bookingPrefix(clientName)
  let suffix = ''
  for (let index = 0; index < REFERENCE_SUFFIX_LENGTH; index += 1) {
    const byte = bytes[index] ?? 0
    suffix += REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length]
  }
  return `${prefix}-${suffix}`
}

/** Случайный reference для новой заявки. Коллизию ловит unique index. */
export function createBookingReference(clientName: string): string {
  return referenceFromEntropy(clientName, randomBytes(REFERENCE_SUFFIX_LENGTH))
}
