/**
 * Сетка слотов записи — «Уровень 1» записи (см.
 * docs/02-architecture/INTEGRATIONS_ROADMAP.md, §4.1).
 *
 * Зачем модуль: до него бот принимал `date` без времени, и заявка «на 28.10»
 * означала «администратор позвонит и согласует». Такая запись не исправляется
 * интеграцией с календарём: в ней нет объекта, который можно куда-то положить.
 * Сначала появляется слот (этот файл), потом занятость из календаря (L2), потом
 * запись события.
 *
 * Модуль намеренно чистый: без `fs`, без сети, без импортов из агента. Всё, что
 * зависит от «сейчас», приходит параметром `now` — иначе тесты зависели бы от
 * дня недели, а поведение — от часового пояса инстанса.
 *
 * Что здесь НЕ делается:
 *  - проверка занятости по календарю компании (это L2, отдельный порт);
 *  - хранение броней (таблица `bookings`, следующая миграция);
 *  - часовые пояса компании: пока все клиенты в Тбилиси, зона фиксирована.
 */

/** Часовой пояс компаний. DST в Грузии нет, поэтому смещение постоянное. */
export const TBILISI_TZ = 'Asia/Tbilisi'

/**
 * Рабочие часы компании.
 *
 * `end` — время закрытия, а не последний слот: при start 10:00, end 18:00 и
 * шаге 60 последний слот начинается в 17:00.
 * `days` — номера дней 1..7 от понедельника: 1 = Пн, 7 = Вс.
 */
export type WorkingHours = {
  start: string
  end: string
  stepMinutes: number
  days: number[]
}

/**
 * Дефолт для MVP: будни и суббота, 10:00–18:00, слот раз в час.
 *
 * Воскресенье выключено намеренно: сервисные компании чаще закрыты, а
 * ответ «в воскресенье не принимаем, ближайшее — понедельник 10:00» выглядит
 * компетентнее, чем запись на нерабочий день. Часы и шаг будут полем конфига
 * клиента, когда появится кабинет.
 */
export const DEFAULT_WORKING_HOURS: WorkingHours = {
  start: '10:00',
  end: '18:00',
  stepMinutes: 60,
  days: [1, 2, 3, 4, 5, 6],
}

/** Занятый интервал внутри одного дня: «12:00–13:00». */
export type TimeRange = { start: string; end: string }

/** День и его свободные слоты — то, что уходит в промпт и в ответ клиенту. */
export type AvailabilityDay = { date: string; slots: string[] }

/**
 * Доступность на несколько дней вперёд. Это единственный источник правды о
 * времени для модели: свои слоты она не придумывает.
 */
export type Availability = { days: AvailabilityDay[] }

export type SlotOptions = {
  /** Занятые интервалы этого дня. Пока пусто; сюда придёт календарь (L2). */
  taken?: TimeRange[]
  /** Момент расчёта. По умолчанию — реальное «сейчас» в Тбилиси. */
  now?: Date
  /**
   * Сколько минут нужно администратору до записи. Запись «через 5 минут»
   * выглядит как сбой, поэтому ближайшее окно отодвигаем.
   */
  leadMinutes?: number
}

const DEFAULT_LEAD_MINUTES = 60

/** Минуты от полуночи. Пустая строка — некорректное время. */
export function clockToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null

  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null

  return hours * 60 + minutes
}

/** Минуты в «HH:MM». */
export function formatClock(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

/** Строгий ISO-день: 2026-10-28. Всё остальное (в том числе «завтра») — нет. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return false

  return isoDateOrEmpty(value) !== ''
}

function isoDateOrEmpty(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return ''

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))

  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return ''
  }

  return `${match[1]}-${match[2]}-${match[3]}`
}

/** Сдвиг календарного дня. Считаем в UTC, чтобы не ловить сдвиг зоны. */
export function addDays(date: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return ''

  const base = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  base.setUTCDate(base.getUTCDate() + days)

  return `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, '0')}-${String(
    base.getUTCDate(),
  ).padStart(2, '0')}`
}

/** День недели: 1 = понедельник … 7 = воскресенье. */
export function weekdayOf(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return 0

  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()
  return ((day + 6) % 7) + 1
}

/**
 * Текущие дата и время в Тбилиси. `Intl` вместо арифметики со смещением:
 * сервер Render живёт в UTC, и любая ручная поправка рано или поздно съедет.
 */
export function tbilisiNow(now: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TBILISI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)

  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ''

  const date = `${pick('year')}-${pick('month')}-${pick('day')}`
  const hours = Number(pick('hour'))
  const minutes = Number(pick('minute'))

  return {
    date,
    minutes: (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0),
  }
}

function overlaps(slotStart: number, slotEnd: number, range: TimeRange): boolean {
  const start = clockToMinutes(range.start)
  const end = clockToMinutes(range.end)
  if (start === null || end === null) return false

  return slotStart < end && slotEnd > start
}

/**
 * Свободные слоты одного дня.
 *
 * Возвращает `HH:MM` в порядке возрастания. Пустой массив — честный ответ:
 * нерабочий день, прошедшая дата, всё занято или кривой конфиг. Вызывающий
 * обязан отличить «нет окон» от «ошибка интеграции» сам (см. §4.4 плана).
 */
export function getAvailableSlots(
  date: string,
  workingHours: WorkingHours = DEFAULT_WORKING_HOURS,
  options: SlotOptions = {},
): string[] {
  const day = isoDateOrEmpty(date)
  if (!day) return []

  if (!workingHours.days.includes(weekdayOf(day))) return []

  const start = clockToMinutes(workingHours.start)
  const end = clockToMinutes(workingHours.end)
  const step = Math.floor(workingHours.stepMinutes)

  // Кривой конфиг — не повод записывать клиента наугад: молча отдаём «нет окон».
  if (start === null || end === null || !Number.isFinite(step) || step < 5 || step > 240) return []

  const now = tbilisiNow(options.now)
  if (day < now.date) return []

  const taken = Array.isArray(options.taken) ? options.taken : []
  const lead = options.leadMinutes ?? DEFAULT_LEAD_MINUTES

  const slots: string[] = []

  // Последний слот должен успеть закончиться до закрытия: `+ step <= end`.
  for (let slotStart = start; slotStart + step <= end; slotStart += step) {
    const slotEnd = slotStart + step

    // Сегодня: не предлагаем время, до которого администратор не успеет.
    if (day === now.date && slotStart < now.minutes + lead) continue

    if (taken.some((range) => overlaps(slotStart, slotEnd, range))) continue

    slots.push(formatClock(slotStart))
  }

  return slots
}

/**
 * Ближайшие дни со свободными окнами.
 *
 * Нужно для промпта и для ответа «на какое время вас записать»: клиент не
 * обязан сам знать, какие дни у компании рабочие. Пустые дни не возвращаем —
 * модель не должна предлагать воскресенье.
 */
export function upcomingSlots(options: {
  count?: number
  workingHours?: WorkingHours
  now?: Date
  leadMinutes?: number
  takenByDate?: Record<string, TimeRange[]>
  /** Сколько дней вперёд просматриваем, чтобы набрать `count` рабочих. */
  maxLookaheadDays?: number
} = {}): AvailabilityDay[] {
  const count = options.count ?? 3
  const workingHours = options.workingHours ?? DEFAULT_WORKING_HOURS
  const maxLookahead = options.maxLookaheadDays ?? 21
  const today = tbilisiNow(options.now).date

  const days: AvailabilityDay[] = []

  for (let offset = 0; offset < maxLookahead && days.length < count; offset += 1) {
    const date = addDays(today, offset)
    if (!date) break

    const slots = getAvailableSlots(date, workingHours, {
      now: options.now,
      leadMinutes: options.leadMinutes,
      taken: options.takenByDate?.[date],
    })

    if (slots.length > 0) days.push({ date, slots })
  }

  return days
}

/* -------------------------------------------------------------------------- */
/* Представление для промпта и для человека                                    */
/* -------------------------------------------------------------------------- */

type Lang = 'ru' | 'ka' | 'en'

const WEEKDAYS: Record<Lang, string[]> = {
  ru: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'],
  ka: ['ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ', 'კვი'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}

/** «28.10 (ср)» — дата без года: её хватает, а места занимает мало. */
export function humanDate(date: string, lang: Lang = 'ru'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return date

  const weekday = weekdayOf(date)
  const label = WEEKDAYS[lang][weekday - 1] ?? ''

  return `${match[3]}.${match[2]}${label ? ` (${label})` : ''}`
}

/**
 * Строка списка для промпта. Дату печатаем в ISO, а не «27.10»: модель передаёт
 * её в инструмент как есть, и лишний шаг «догадайся про год» — это лишний
 * способ ошибиться. Язык промпта русский, ответа — язык клиента, поэтому это
 * разные функции: смешивать нельзя, иначе грузинский клиент получит русские
 * дни недели в ответе.
 */
export function availabilityForPrompt(days: AvailabilityDay[]): string {
  if (days.length === 0) return 'Свободных окон нет.'

  return days
    .map((day) => {
      const weekday = WEEKDAYS.ru[weekdayOf(day.date) - 1] ?? ''
      return `— ${day.date}${weekday ? ` (${weekday})` : ''}: ${day.slots.join(', ')}`
    })
    .join('\n')
}

/** Одна строка для ответа клиенту: «28.10 (ср) — 10:00, 11:00». */
export function availabilityForHuman(day: AvailabilityDay, lang: Lang, maxSlots = 5): string {
  const slots = day.slots.slice(0, maxSlots)
  const rest = day.slots.length - slots.length
  const tail = rest > 0 ? ', …' : ''

  return `${humanDate(day.date, lang)} — ${slots.join(', ')}${tail}`
}

/**
 * Локальное тбилисское время → UTC ISO для timestamptz. Грузия живёт в UTC+4
 * без DST, поэтому арифметика фиксированная; хранить timestamptz удобнее, чем
 * строку «дата, время», и по нему можно строить unique index.
 */
export function bookingStartEnd(
  date: string,
  time: string,
  durationMinutes = 60,
): { startTime: string; endTime: string } | null {
  if (!isIsoDate(date)) return null
  const minutes = clockToMinutes(time)
  if (minutes === null) return null

  const [year, month, day] = date.split('-').map(Number)
  const start = Date.UTC(year, month - 1, day, Math.floor(minutes / 60) - 4, minutes % 60, 0, 0)
  const duration = Math.max(5, Math.min(480, Math.floor(durationMinutes)))
  return {
    startTime: new Date(start).toISOString(),
    endTime: new Date(start + duration * 60_000).toISOString(),
  }
}

/** Обратное к bookingStartEnd: timestamptz → локальная дата/время Тбилиси. */
export function tbilisiLocalParts(iso: string): { date: string; time: string } | null {
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return null

  const local = new Date(parsed + 4 * 60 * 60 * 1000)
  return {
    date: local.toISOString().slice(0, 10),
    time: local.toISOString().slice(11, 16),
  }
}
