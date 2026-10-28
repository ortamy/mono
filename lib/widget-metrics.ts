import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Счётчик активности виджета — «сколько открыли, сколько спросили, сколько
 * оставили заявку».
 *
 * Зачем: первый аргумент в разговоре с компанией — не «у нас умный бот», а
 * «за неделю бот ответил на 43 вопроса и принёс 6 заявок». Без цифр этот
 * аргумент не существует, а полноценная аналитика (PostHog, Metabase) сейчас
 * была бы тратой дня на первое же демо.
 *
 * Почему файл, а не база: Supabase-проект недоступен, а на Render диск живёт
 * столько же, сколько инстанс. Для пилота этого достаточно: данные переживают
 * деплой и перезапуск процесса, а при переезде на настоящую базу меняется
 * только этот модуль — интерфейс recordSnapshot/summary остаётся.
 *
 * Счётчики в памяти + периодический сброс в файл: писать на каждый чих нельзя
 * (чат — горячий путь), поэтому состояние пишется при каждом изменении, но
 * только одним маленьким JSON-файлом (десятки байт).
 */

export type WidgetEventKind = 'open' | 'message' | 'lead'

export type WidgetCounters = {
  open: number
  message: number
  lead: number
}

const METRICS_DIR = 'tmp-metrics'
const STATE_FILE = join(METRICS_DIR, 'state.json')
const SUMMARY_DIR = METRICS_DIR

type State = Record<string, WidgetCounters>

/** Ключ -> счётчики. Загружается из файла один раз при старте процесса. */
let state: State | null = null

function emptyCounters(): WidgetCounters {
  return { open: 0, message: 0, lead: 0 }
}

function loadState(): State {
  if (state) return state

  state = {}
  try {
    if (existsSync(STATE_FILE)) {
      const parsed: unknown = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          const counters = value as Partial<WidgetCounters>
          state[key] = {
            open: Number(counters?.open) || 0,
            message: Number(counters?.message) || 0,
            lead: Number(counters?.lead) || 0,
          }
        }
      }
    }
  } catch {
    // Битый файл не должен ронять виджет — начинаем считать заново.
    state = {}
  }

  return state
}

function persist(): void {
  try {
    mkdirSync(METRICS_DIR, { recursive: true })
    writeFileSync(STATE_FILE, JSON.stringify(state ?? {}), 'utf8')
  } catch {
    // Диск только для чтения (или заполнен) — счётчики остаются в памяти.
    // Терять статистику неприятно, но ронять из-за неё чат недопустимо.
  }
}

/** Учесть событие виджета. Вызывается из /api/widget/*. */
export function recordWidgetEvent(apiKey: string, kind: WidgetEventKind): void {
  if (!apiKey) return
  const current = loadState()
  const counters = current[apiKey] ?? (current[apiKey] = emptyCounters())
  counters[kind] += 1
  persist()
}

/** Снимок всех счётчиков — для сводки и ручной проверки. */
export function widgetStats(): Array<{ apiKey: string } & WidgetCounters> {
  return Object.entries(loadState()).map(([apiKey, counters]) => ({ apiKey, ...counters }))
}

/** Общие суммы по всем ключам. */
export function widgetTotals(): WidgetCounters {
  return widgetStats().reduce<WidgetCounters>(
    (acc, row) => ({
      open: acc.open + row.open,
      message: acc.message + row.message,
      lead: acc.lead + row.lead,
    }),
    emptyCounters(),
  )
}

/** Локальная дата Тбилиси в формате YYYY-MM-DD — по ней же помечаем отправку. */
export function tbilisiDateKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)

  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return `${pick('year')}-${pick('month')}-${pick('day')}`
}

function summaryMarkerPath(dateKey: string): string {
  return join(SUMMARY_DIR, `summary-${dateKey}.sent`)
}

/** Отправляли ли уже сводку за этот день (защита от двойного запуска крона). */
export function summaryAlreadySent(dateKey: string): boolean {
  try {
    return existsSync(summaryMarkerPath(dateKey))
  } catch {
    return false
  }
}

export function markSummarySent(dateKey: string): void {
  try {
    mkdirSync(SUMMARY_DIR, { recursive: true })
    writeFileSync(summaryMarkerPath(dateKey), new Date().toISOString(), 'utf8')
  } catch {
    // Если пометку записать не удалось, при следующем запуске сводка уйдёт
    // повторно — это лучше, чем потерять её совсем.
  }
}

/**
 * Текст ежедневной сводки. Названия клиентов подставляются по ключу:
 * владельцу полезнее «Dental House», чем sk_demo_dental.
 */
export function summaryText(dateKey: string, names: Record<string, string> = {}): string {
  const rows = widgetStats()
  if (rows.length === 0) {
    return [
      `<b>Сводка виджета · ${dateKey}</b>`,
      '',
      'За сутки активности не было.',
    ].join('\n')
  }

  const totals = widgetTotals()
  const lines = rows
    .sort((a, b) => b.message - a.message)
    .map((row) => {
      const name = names[row.apiKey] ?? row.apiKey
      return `• ${name}: открытий ${row.open}, сообщений ${row.message}, заявок ${row.lead}`
    })

  return [
    `<b>Сводка виджета · ${dateKey}</b>`,
    '',
    ...lines,
    '',
    `Итого: ${totals.open} открытий, ${totals.message} сообщений, ${totals.lead} заявок.`,
  ].join('\n')
}
