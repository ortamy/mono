/**
 * Реальные брони: Supabase `bookings` или файловый `data/bookings.json`.
 *
 * Модуль нужен, чтобы два посетителя не получили один и тот же слот. Сетка
 * `lib/booking.ts` остаётся чистой; здесь только хранение, проверка пересечений
 * и уникальный ключ владельца (`account:<id>` или хеш публичного api_key).
 *
 * Supabase — источник правды, когда настроен. Если таблицы `bookings` ещё нет,
 * локальная разработка/пилот работают на файле; в лог пишется предупреждение.
 */

import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase'
import { tbilisiLocalParts, type TimeRange } from './booking'

export type BookingStatus = 'confirmed' | 'cancelled'

export type Booking = {
  id: string
  accountId: string | null
  ownerKey: string
  clientName: string
  phone: string
  service: string
  startTime: string
  endTime: string
  status: BookingStatus
  createdAt: string
}

export type BookingInput = {
  accountId?: string | null
  ownerKey: string
  clientName: string
  phone: string
  service: string
  startTime: string
  endTime: string
}

type BookingRow = {
  id: string
  account_id: string | null
  owner_key: string
  client_name: string
  phone: string
  service: string
  start_time: string
  end_time: string
  status: BookingStatus
  created_at: string
}

const FILE_PATH = process.env.MONO_BOOKINGS_STORE || join(process.cwd(), 'data', 'bookings.json')
let writeQueue: Promise<unknown> = Promise.resolve()
let missingTableWarned = false

function mapRow(row: BookingRow): Booking {
  return {
    id: row.id,
    accountId: row.account_id,
    ownerKey: row.owner_key,
    clientName: row.client_name,
    phone: row.phone,
    service: row.service,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status === 'cancelled' ? 'cancelled' : 'confirmed',
    createdAt: row.created_at,
  }
}

function readFileBookings(): Booking[] {
  try {
    if (!existsSync(FILE_PATH)) return []
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is Booking =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Booking).id === 'string' &&
        typeof (item as Booking).ownerKey === 'string' &&
        typeof (item as Booking).startTime === 'string' &&
        typeof (item as Booking).endTime === 'string',
    )
  } catch {
    return []
  }
}

function writeFileBookings(bookings: Booking[]): void {
  try {
    mkdirSync(dirname(FILE_PATH), { recursive: true })
    const temp = `${FILE_PATH}.tmp`
    writeFileSync(temp, `${JSON.stringify(bookings.slice(-5000), null, 2)}\n`, 'utf8')
    renameSync(temp, FILE_PATH)
  } catch (error) {
    console.warn('[bookings] file write failed:', error instanceof Error ? error.message : error)
  }
}

function isMissingTable(message: string): boolean {
  return /42P01|does not exist|Could not find the table|schema cache/i.test(message)
}

function isUniqueViolation(message: string): boolean {
  return /23505|duplicate key|unique constraint/i.test(message)
}

/** Стабильный ключ владельца без хранения публичного api_key в БД. */
export function bookingOwnerKey(options: {
  accountId?: string | null
  apiKey?: string | null
}): string {
  if (options.accountId) return `account:${options.accountId}`
  const key = String(options.apiKey || '').trim()
  if (key) return `pilot:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`
  return 'pilot:unknown'
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return Date.parse(aStart) < Date.parse(bEnd) && Date.parse(aEnd) > Date.parse(bStart)
}

/**
 * Создать подтверждённую бронь. Возвращает `slot_taken`, если активная бронь
 * того же владельца пересекается по времени. Уникальный индекс в Supabase —
 * финальная защита от гонки.
 */
export async function createBooking(
  input: BookingInput,
): Promise<{ ok: true; booking: Booking } | { ok: false; error: 'slot_taken' | string }> {
  if (!input.ownerKey || !input.startTime || !input.endTime) {
    return { ok: false, error: 'Некорректное время брони' }
  }
  if (Date.parse(input.startTime) >= Date.parse(input.endTime)) {
    return { ok: false, error: 'Некорректный интервал брони' }
  }

  if (await isSupabaseReady()) {
    const client = serviceClient()
    if (!client) return { ok: false, error: 'Supabase не настроен' }
    const { data, error } = await client
      .from('bookings')
      .insert({
        account_id: input.accountId ?? null,
        owner_key: input.ownerKey,
        client_name: input.clientName.slice(0, 255),
        phone: input.phone.slice(0, 50),
        service: input.service.slice(0, 255),
        start_time: input.startTime,
        end_time: input.endTime,
        status: 'confirmed',
      })
      .select('*')
      .single()

    if (!error && data) return { ok: true, booking: mapRow(data as BookingRow) }
    if (error && isUniqueViolation(error.message)) return { ok: false, error: 'slot_taken' }
    if (error && isMissingTable(error.message)) {
      if (!missingTableWarned) {
        missingTableWarned = true
        console.warn('[bookings] table is missing — run migration 024; using file store')
      }
    } else if (error) {
      throw new Error(error.message)
    }
  }

  const task = writeQueue.then(() => {
    const bookings = readFileBookings()
    const conflict = bookings.some(
      (booking) =>
        booking.status === 'confirmed' &&
        booking.ownerKey === input.ownerKey &&
        overlaps(booking.startTime, booking.endTime, input.startTime, input.endTime),
    )
    if (conflict) return { ok: false as const, error: 'slot_taken' as const }

    const booking: Booking = {
      id: randomUUID(),
      accountId: input.accountId ?? null,
      ownerKey: input.ownerKey,
      clientName: input.clientName.slice(0, 255),
      phone: input.phone.slice(0, 50),
      service: input.service.slice(0, 255),
      startTime: input.startTime,
      endTime: input.endTime,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    }
    bookings.push(booking)
    writeFileBookings(bookings)
    return { ok: true as const, booking }
  })

  writeQueue = task.catch(() => undefined)
  return task
}

/** Активные брони владельца в диапазоне; нужны для сетки слотов. */
export async function listActiveBookings(
  ownerKey: string,
  fromIso: string,
  toIso: string,
): Promise<Booking[]> {
  if (await isSupabaseReady()) {
    const client = serviceClient()
    if (!client) return []
    const { data, error } = await client
      .from('bookings')
      .select('*')
      .eq('owner_key', ownerKey)
      .eq('status', 'confirmed')
      .lt('start_time', toIso)
      .gt('end_time', fromIso)
      .order('start_time', { ascending: true })
      .limit(5000)

    if (!error) return ((data || []) as BookingRow[]).map(mapRow)
    if (isMissingTable(error.message)) {
      if (!missingTableWarned) {
        missingTableWarned = true
        console.warn('[bookings] table is missing — run migration 024; using file store')
      }
    } else {
      throw new Error(error.message)
    }
  }

  return readFileBookings().filter(
    (booking) =>
      booking.ownerKey === ownerKey &&
      booking.status === 'confirmed' &&
      overlaps(booking.startTime, booking.endTime, fromIso, toIso),
  )
}

/**
 * Все подтверждённые брони владельца — без окна по времени.
 *
 * Нужен кабинету: «сколько записей сделали за 30 дней» считается по
 * `createdAt`, а `listActiveBookings` фильтрует по `start_time` и для этого не
 * годится. Сетка слотов продолжает пользоваться оконной версией.
 */
export async function listBookingsForOwner(ownerKey: string, limit = 1000): Promise<Booking[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 5000)

  if (await isSupabaseReady()) {
    const client = serviceClient()
    if (!client) return []
    const { data, error } = await client
      .from('bookings')
      .select('*')
      .eq('owner_key', ownerKey)
      .eq('status', 'confirmed')
      .order('start_time', { ascending: false })
      .limit(safeLimit)

    if (!error) return ((data || []) as BookingRow[]).map(mapRow)
    if (isMissingTable(error.message)) {
      if (!missingTableWarned) {
        missingTableWarned = true
        console.warn('[bookings] table is missing — run migration 024; using file store')
      }
    } else {
      throw new Error(error.message)
    }
  }

  return readFileBookings()
    .filter((booking) => booking.ownerKey === ownerKey && booking.status === 'confirmed')
    .sort((left, right) => right.startTime.localeCompare(left.startTime))
    .slice(0, safeLimit)
}

/** Отменить/освободить бронь. Используется, если заявка не сохранилась. */
export async function cancelBooking(id: string): Promise<void> {
  if (await isSupabaseReady()) {
    const client = serviceClient()
    if (client) {
      const { error } = await client.from('bookings').update({ status: 'cancelled' }).eq('id', id)
      if (!error) return
      if (!isMissingTable(error.message)) throw new Error(error.message)
    }
  }

  const task = writeQueue.then(() => {
    const bookings = readFileBookings()
    const booking = bookings.find((item) => item.id === id)
    if (booking) {
      booking.status = 'cancelled'
      writeFileBookings(bookings)
    }
  })
  writeQueue = task.catch(() => undefined)
  await task
}

/** Превратить UTC-брони в занятые интервалы по локальным дням Тбилиси. */
export function takenByDateFromBookings(bookings: Booking[]): Record<string, TimeRange[]> {
  const byDate: Record<string, TimeRange[]> = {}
  for (const booking of bookings) {
    const start = tbilisiLocalParts(booking.startTime)
    const end = tbilisiLocalParts(booking.endTime)
    if (!start || !end) continue
    if (start.date === end.date) {
      byDate[start.date] = [...(byDate[start.date] ?? []), { start: start.time, end: end.time }]
    } else {
      byDate[start.date] = [...(byDate[start.date] ?? []), { start: start.time, end: '23:59' }]
      byDate[end.date] = [...(byDate[end.date] ?? []), { start: '00:00', end: end.time }]
    }
  }
  return byDate
}
