/**
 * UI-блоки виджета: типизированный контракт между сервером и `public/widget.js`.
 *
 * Зачем отдельный модуль, а не поля прямо в ответе `/api/widget/chat`:
 *   - старый закэшированный виджет не понимает `ui` и обязан продолжать
 *     работать по текстовому `reply`; новая разметка — только аддитивный слой;
 *   - блоки строит сервер из уже проверенных данных (слоты, запись, менеджер),
 *     а не модель: модель не должна уметь присылать HTML или произвольные URL;
 *   - один allowlist типов не даёт десяти одноразовым карточкам разъехаться по
 *     форме, лимитам и локализации.
 *
 * Модуль изоморфный по типам, но схемы и билдеры используются на сервере.
 * В `public/widget.js` этот файл не импортируется: там vanilla JS и защитная
 * проверка входящих блоков.
 */

import { z } from 'zod'
import { humanDate, isIsoDate, type Availability } from './booking'
import type { WidgetLang } from './widget-config'

/** Версия протокола. Старый виджет её игнорирует, новый — проверяет. */
export const WIDGET_UI_VERSION = 1

/** Больше четырёх блоков в одном ответе не нужно: это уже не чат, а экран. */
export const MAX_UI_BLOCKS = 4

/** 10 дней по 24 слота — потолок для одного canvas; больше не влезает в панель. */
export const MAX_CANVAS_DAYS = 10
export const MAX_CANVAS_SLOTS = 24

/** 32 КБ на весь `ui`-массив: ответ должен оставаться дешёвым для мобильной сети. */
export const MAX_UI_PAYLOAD_BYTES = 32 * 1024

/** Сценарии, для которых есть сетка «услуга + дата + время». */
export const CANVAS_MODES = ['booking', 'beauty', 'auto', 'winery'] as const
export type CanvasMode = (typeof CANVAS_MODES)[number]

/** Сценарий, для которого имеет смысл сетка «услуга + дата + время». */
export function isCanvasMode(value: unknown): value is CanvasMode {
  return typeof value === 'string' && (CANVAS_MODES as readonly string[]).includes(value)
}

/** Категории перевода на человека: в блок не попадает свободный текст причины. */
export const HANDOFF_REASONS = ['requested', 'knowledge_gap', 'complaint', 'unknown'] as const
export type HandoffReason = (typeof HANDOFF_REASONS)[number]

const BLOCK_ID_RE = /^[a-z0-9_]{6,64}$/
const REFERENCE_RE = /^[A-Z]{2,4}-[A-HJ-NP-Z2-9]{4,8}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T/

const LANG_ENUM = z.enum(['ru', 'ka', 'en'])
const CANVAS_MODE_ENUM = z.enum(CANVAS_MODES)
const HANDOFF_REASON_ENUM = z.enum(HANDOFF_REASONS)

function isIsoDateTime(value: string): boolean {
  return ISO_DATE_TIME_RE.test(value) && Number.isFinite(Date.parse(value))
}

/**
 * Разрешённые ссылки в блоках. Только https и tel: `javascript:`, `data:`,
 * `mailto:` и относительные пути отбрасываются. Ссылки приходят с сервера, но
 * проверяем их ещё раз на границе схемы — это дешевле, чем доверять будущему
 * вызывающему коду.
 */
export function isSafeWidgetHref(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const href = value.trim()
  if (!href) return false

  if (href.startsWith('tel:')) {
    return /^tel:\+?[0-9 ()-]{3,40}$/.test(href)
  }

  try {
    const url = new URL(href)
    return url.protocol === 'https:'
  } catch {
    return false
  }
}

/** PNG data URL для QR: только то, что виджет сможет показать как <img>. */
function isQrDataUrl(value: string): boolean {
  return value.startsWith('data:image/png;base64,') && value.length <= 24_000
}

const serviceSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    durationMin: z.number().int().min(5).max(480).optional(),
    priceText: z.string().trim().max(40).optional(),
  })
  .strict()

const slotSchema = z
  .object({
    time: z.string().regex(TIME_RE),
    disabled: z.boolean().optional(),
  })
  .strict()

const daySchema = z
  .object({
    date: z.string().refine(isIsoDate),
    label: z.string().trim().min(1).max(60),
    slots: z.array(slotSchema).min(1).max(MAX_CANVAS_SLOTS),
  })
  .strict()

const prefillSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(60).optional(),
  })
  .strict()

const canvasErrorSchema = z
  .object({
    code: z.enum(['slot_taken', 'no_slots', 'invalid', 'handoff']),
    message: z.string().trim().min(1).max(200),
  })
  .strict()

const canvasCopySchema = z
  .object({
    title: z.string().trim().max(80).optional(),
    subtitle: z.string().trim().max(120).optional(),
    cta: z.string().trim().max(40).optional(),
    serviceLabel: z.string().trim().max(40).optional(),
    dateLabel: z.string().trim().max(40).optional(),
    timeLabel: z.string().trim().max(40).optional(),
    contactLabel: z.string().trim().max(40).optional(),
    submitLabel: z.string().trim().max(40).optional(),
  })
  .strict()

export const bookingCanvasPropsSchema = z
  .object({
    mode: CANVAS_MODE_ENUM,
    lang: LANG_ENUM,
    service: serviceSchema.nullable().optional(),
    services: z.array(serviceSchema).max(8).optional(),
    days: z.array(daySchema).min(1).max(MAX_CANVAS_DAYS),
    selection: z
      .object({
        date: z.string().refine(isIsoDate).optional(),
        time: z.string().regex(TIME_RE).optional(),
      })
      .strict()
      .optional(),
    prefill: prefillSchema.optional(),
    policy: z.enum(['request', 'confirmed']),
    generatedAt: z.string().refine(isIsoDateTime),
    error: canvasErrorSchema.optional(),
    copy: canvasCopySchema.optional(),
  })
  .strict()

const passAppointmentSchema = z
  .object({
    date: z.string().refine(isIsoDate),
    time: z.string().regex(TIME_RE),
    service: z.string().trim().min(1).max(120),
    durationMin: z.number().int().min(5).max(480).optional(),
    priceText: z.string().trim().max(40).optional(),
    specialist: z.string().trim().max(80).optional(),
    address: z.string().trim().max(200).optional(),
    phoneMasked: z.string().trim().max(40).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict()

const passActionSchema = z
  .object({
    id: z.enum(['ics', 'directions', 'call', 'reschedule', 'qr']),
    label: z.string().trim().min(1).max(40),
    href: z.string().trim().max(500).refine(isSafeWidgetHref).optional(),
  })
  .strict()
  .superRefine((action, ctx) => {
    if ((action.id === 'directions' || action.id === 'call') && !action.href) {
      ctx.addIssue({
        code: 'custom',
        message: `action ${action.id} requires href`,
      })
    }
  })

const passQrSchema = z
  .object({
    dataUrl: z.string().refine(isQrDataUrl),
    alt: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(160),
  })
  .strict()

const passCopySchema = z
  .object({
    statusLabel: z.string().trim().max(200).optional(),
    note: z.string().trim().max(200).optional(),
    prep: z.string().trim().max(200).optional(),
    disclaimer: z.string().trim().max(200).optional(),
  })
  .strict()

export const appointmentPassPropsSchema = z
  .object({
    status: z.enum(['requested', 'confirmed']),
    reference: z.string().regex(REFERENCE_RE),
    appointment: passAppointmentSchema,
    qr: passQrSchema.optional(),
    actions: z.array(passActionSchema).min(1).max(5),
    copy: passCopySchema.optional(),
    createdAt: z.string().refine(isIsoDateTime),
    lang: LANG_ENUM,
  })
  .strict()

const managerSchema = z
  .object({
    name: z.string().trim().max(60).optional(),
    role: z.string().trim().max(60).optional(),
    responseTimeText: z.string().trim().max(60).optional(),
  })
  .strict()

const handoffCopySchema = z
  .object({
    systemLine: z.string().trim().max(160).optional(),
    waiting: z.string().trim().max(160).optional(),
    connected: z.string().trim().max(160).optional(),
  })
  .strict()

export const handoffPropsSchema = z
  .object({
    status: z.literal('waiting_manager'),
    lang: LANG_ENUM,
    manager: managerSchema.optional(),
    reasonCategory: HANDOFF_REASON_ENUM,
    startedAt: z.string().refine(isIsoDateTime),
    typing: z.boolean(),
    copy: handoffCopySchema.optional(),
  })
  .strict()

const blockBase = {
  version: z.literal(WIDGET_UI_VERSION),
  id: z.string().regex(BLOCK_ID_RE),
}

export const bookingCanvasBlockSchema = z
  .object({
    type: z.literal('booking_canvas'),
    ...blockBase,
    props: bookingCanvasPropsSchema,
  })
  .strict()

export const appointmentPassBlockSchema = z
  .object({
    type: z.literal('appointment_pass'),
    ...blockBase,
    props: appointmentPassPropsSchema,
  })
  .strict()

export const handoffBlockSchema = z
  .object({
    type: z.literal('handoff'),
    ...blockBase,
    props: handoffPropsSchema,
  })
  .strict()

export const uiBlockSchema = z.discriminatedUnion('type', [
  bookingCanvasBlockSchema,
  appointmentPassBlockSchema,
  handoffBlockSchema,
])

export const uiBlocksSchema = z.array(uiBlockSchema).max(MAX_UI_BLOCKS)

export const widgetUiPayloadSchema = z
  .object({
    ui_version: z.literal(WIDGET_UI_VERSION),
    ui: uiBlocksSchema,
  })
  .strict()

export type BookingCanvasProps = z.infer<typeof bookingCanvasPropsSchema>
export type BookingCanvasBlock = z.infer<typeof bookingCanvasBlockSchema>
export type AppointmentPassProps = z.infer<typeof appointmentPassPropsSchema>
export type AppointmentPassBlock = z.infer<typeof appointmentPassBlockSchema>
export type HandoffProps = z.infer<typeof handoffPropsSchema>
export type HandoffBlock = z.infer<typeof handoffBlockSchema>
export type UiBlock = z.infer<typeof uiBlockSchema>
export type WidgetUiPayload = z.infer<typeof widgetUiPayloadSchema>
export type WidgetService = z.infer<typeof serviceSchema>
export type AppointmentPassAction = z.infer<typeof passActionSchema>

/** Стабильный id для DOM-узла блока; не секрет и не ключ идемпотентности. */
function makeBlockId(prefix: 'bc' | 'pass' | 'ho'): string {
  const stamp = Date.now().toString(36)
  const entropy = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${stamp}${entropy}`.slice(0, 64)
}

function normalizeService(value: ServiceLike | null | undefined): WidgetService | null {
  if (!value || typeof value.name !== 'string') return null
  const name = value.name.trim().slice(0, 120)
  if (!name) return null

  const service: WidgetService = { name }
  if (typeof value.durationMin === 'number' && Number.isFinite(value.durationMin)) {
    service.durationMin = Math.max(5, Math.min(480, Math.round(value.durationMin)))
  }
  if (typeof value.priceText === 'string' && value.priceText.trim()) {
    service.priceText = value.priceText.trim().slice(0, 40)
  }
  return service
}

function normalizeServices(values: ServiceLike[] | undefined): WidgetService[] | undefined {
  if (!Array.isArray(values)) return undefined
  const services = values
    .map(normalizeService)
    .filter((service): service is WidgetService => Boolean(service))
    .slice(0, 8)
  return services.length > 0 ? services : undefined
}

export interface ServiceLike {
  name: string
  durationMin?: number
  priceText?: string
}

export interface BookingCanvasInput {
  availability: Availability
  mode: CanvasMode
  lang: WidgetLang
  service?: ServiceLike | null
  services?: ServiceLike[]
  prefill?: { name?: string; phone?: string }
  /**
   * Что подсветить при открытии: день и/или время.
   *
   * Нужно WebMCP-инструменту подготовки записи: агент приносит «хочу в
   * четверг в 15:00», и панель должна открыться на этом слоте, а не заставить
   * человека искать его заново. Схема canvas это поле уже поддерживала —
   * виджет выставляет по нему `canvasState`, — но собрать его было нечем.
   * Невалидные значения отбрасываются: лучше без подсветки, чем панель,
   * открытая на несуществующем дне.
   */
  selection?: { date?: string; time?: string }
  error?: { code: 'slot_taken' | 'no_slots' | 'invalid' | 'handoff'; message: string }
  generatedAt?: string
}

/**
 * Собрать canvas из серверной сетки. Дни и слоты обрезаются по лимитам, пустые
 * дни выкидываются: canvas без слотов бессмысленен, вызывающий должен отдать
 * текстовый ответ «свободных окон нет».
 */
export function buildBookingCanvas(input: BookingCanvasInput): BookingCanvasBlock {
  const days = input.availability.days
    .slice(0, MAX_CANVAS_DAYS)
    .map((day) => ({
      date: day.date,
      label: humanDate(day.date, input.lang),
      slots: day.slots.slice(0, MAX_CANVAS_SLOTS).map((time) => ({ time })),
    }))
    .filter((day) => day.slots.length > 0)

  if (days.length === 0) {
    throw new Error('booking_canvas requires at least one day with slots')
  }

  const service = normalizeService(input.service)
  const services = normalizeServices(input.services)

  const props: BookingCanvasProps = {
    mode: input.mode,
    lang: input.lang,
    days,
    policy: 'confirmed',
    generatedAt: isIsoDateTime(input.generatedAt ?? '') ? String(input.generatedAt) : new Date().toISOString(),
  }

  if (service) props.service = service
  if (services) props.services = services
  if (input.prefill) {
    const prefill: NonNullable<BookingCanvasProps['prefill']> = {}
    if (typeof input.prefill.name === 'string' && input.prefill.name.trim()) {
      prefill.name = input.prefill.name.trim().slice(0, 120)
    }
    if (typeof input.prefill.phone === 'string' && input.prefill.phone.trim()) {
      prefill.phone = input.prefill.phone.trim().slice(0, 60)
    }
    if (Object.keys(prefill).length > 0) props.prefill = prefill
  }
  if (input.selection) {
    const selection: NonNullable<BookingCanvasProps['selection']> = {}
    if (typeof input.selection.date === 'string' && isIsoDate(input.selection.date)) {
      selection.date = input.selection.date
    }
    if (typeof input.selection.time === 'string' && TIME_RE.test(input.selection.time)) {
      selection.time = input.selection.time
    }
    if (Object.keys(selection).length > 0) props.selection = selection
  }
  if (input.error && input.error.message.trim()) {
    props.error = {
      code: input.error.code,
      message: input.error.message.trim().slice(0, 200),
    }
  }

  return bookingCanvasBlockSchema.parse({
    type: 'booking_canvas',
    version: WIDGET_UI_VERSION,
    id: makeBlockId('bc'),
    props,
  })
}

export interface PassAppointmentInput {
  /** ISO-дата или строка «YYYY-MM-DD, HH:MM» из legacy Appointment. */
  date: string
  time?: string
  service: string
  durationMin?: number
  priceText?: string
  specialist?: string
  address?: string
  notes?: string
  /** Полный телефон не попадает в pass: только маскированный. */
  phone?: string
  /** Готовая tel:-ссылка, если её можно безопасно показать. */
  callHref?: string
}

export interface AppointmentPassInput {
  reference: string
  appointment: PassAppointmentInput
  lang: WidgetLang
  status?: 'requested' | 'confirmed'
  qr?: { dataUrl: string; alt?: string; text?: string }
  actions?: AppointmentPassAction[]
  copy?: AppointmentPassProps['copy']
  createdAt?: string
}

interface PassActionLabels {
  ics: string
  directions: string
  call: string
  reschedule: string
  qr: string
}

const PASS_ACTION_LABELS: Record<WidgetLang, PassActionLabels> = {
  ru: {
    ics: 'В календарь',
    directions: 'Маршрут',
    call: 'Позвонить',
    reschedule: 'Перенести',
    qr: 'Показать QR',
  },
  ka: {
    ics: 'კალენდარში',
    directions: 'მარშრუტი',
    call: 'დარეკვა',
    reschedule: 'გადატანა',
    qr: 'QR-ის ჩვენება',
  },
  en: {
    ics: 'Add to calendar',
    directions: 'Directions',
    call: 'Call',
    reschedule: 'Reschedule',
    qr: 'Show QR',
  },
}

function maskPhone(phone: string | undefined): string | undefined {
  if (!phone) return undefined
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 6) return undefined
  const prefix = phone.trim().startsWith('+') ? `+${digits.slice(0, 3)}` : digits.slice(0, 3)
  return `${prefix} *** ** ${digits.slice(-2)}`
}

function splitAppointmentDate(value: string): { date: string; time?: string } {
  const [datePart, timePart] = value.split(',').map((part) => part.trim())
  const date = isIsoDate(datePart) ? datePart : isIsoDate(value) ? value : ''
  const time = timePart && TIME_RE.test(timePart) ? timePart : undefined
  return { date, time }
}

function buildDefaultActions(input: AppointmentPassInput, labels: PassActionLabels): AppointmentPassAction[] {
  const actions: AppointmentPassAction[] = [{ id: 'ics', label: labels.ics }]

  if (input.qr) {
    actions.push({ id: 'qr', label: labels.qr })
  }

  const address = input.appointment.address?.trim()
  if (address) {
    actions.push({
      id: 'directions',
      label: labels.directions,
      href: `https://maps.google.com/?q=${encodeURIComponent(address)}`,
    })
  }

  if (input.appointment.callHref && isSafeWidgetHref(input.appointment.callHref)) {
    actions.push({ id: 'call', label: labels.call, href: input.appointment.callHref })
  }

  actions.push({ id: 'reschedule', label: labels.reschedule })
  return actions.slice(0, 5)
}

/**
 * Собрать pass. Legacy `appointment.date` приходит строкой «дата, время»:
 * разбираем её здесь, чтобы старый контракт не протёк в новый блок.
 */
export function buildAppointmentPass(input: AppointmentPassInput): AppointmentPassBlock {
  const split = splitAppointmentDate(input.appointment.date)
  const time = input.appointment.time || split.time
  if (!split.date || !time) {
    throw new Error('appointment_pass requires date and time')
  }

  const labels = PASS_ACTION_LABELS[input.lang]
  const appointment: AppointmentPassProps['appointment'] = {
    date: split.date,
    time,
    service: input.appointment.service.trim().slice(0, 120),
  }

  if (typeof input.appointment.durationMin === 'number') {
    appointment.durationMin = Math.max(5, Math.min(480, Math.round(input.appointment.durationMin)))
  }
  if (input.appointment.priceText?.trim()) appointment.priceText = input.appointment.priceText.trim().slice(0, 40)
  if (input.appointment.specialist?.trim()) appointment.specialist = input.appointment.specialist.trim().slice(0, 80)
  if (input.appointment.address?.trim()) appointment.address = input.appointment.address.trim().slice(0, 200)
  if (input.appointment.notes?.trim()) appointment.notes = input.appointment.notes.trim().slice(0, 300)

  const phoneMasked = maskPhone(input.appointment.phone)
  if (phoneMasked) appointment.phoneMasked = phoneMasked

  const props: AppointmentPassProps = {
    status: input.status ?? 'requested',
    reference: input.reference.trim(),
    appointment,
    actions: input.actions?.slice(0, 5) ?? buildDefaultActions(input, labels),
    createdAt: isIsoDateTime(input.createdAt ?? '') ? String(input.createdAt) : new Date().toISOString(),
    lang: input.lang,
  }

  if (input.qr) {
    props.qr = {
      dataUrl: input.qr.dataUrl,
      alt: input.qr.alt?.trim().slice(0, 80) || (input.lang === 'ru' ? 'QR-код записи' : input.lang === 'ka' ? 'ჯავშნის QR' : 'Booking QR'),
      text: input.qr.text?.trim().slice(0, 160) || input.reference.trim(),
    }
  }
  if (input.copy) props.copy = input.copy

  return appointmentPassBlockSchema.parse({
    type: 'appointment_pass',
    version: WIDGET_UI_VERSION,
    id: makeBlockId('pass'),
    props,
  })
}

export interface HandoffInput {
  lang: WidgetLang
  reasonCategory: HandoffReason
  startedAt?: string
  manager?: { name?: string; role?: string; responseTimeText?: string }
  copy?: HandoffProps['copy']
}

export function buildHandoff(input: HandoffInput): HandoffBlock {
  const props: HandoffProps = {
    status: 'waiting_manager',
    lang: input.lang,
    reasonCategory: input.reasonCategory,
    startedAt: isIsoDateTime(input.startedAt ?? '') ? String(input.startedAt) : new Date().toISOString(),
    typing: false,
  }

  if (input.manager) {
    const manager: NonNullable<HandoffProps['manager']> = {}
    if (input.manager.name?.trim()) manager.name = input.manager.name.trim().slice(0, 60)
    if (input.manager.role?.trim()) manager.role = input.manager.role.trim().slice(0, 60)
    if (input.manager.responseTimeText?.trim()) {
      manager.responseTimeText = input.manager.responseTimeText.trim().slice(0, 60)
    }
    if (Object.keys(manager).length > 0) props.manager = manager
  }
  if (input.copy) props.copy = input.copy

  return handoffBlockSchema.parse({
    type: 'handoff',
    version: WIDGET_UI_VERSION,
    id: makeBlockId('ho'),
    props,
  })
}

/**
 * Собрать аддитивный `ui`-payload. Пустой список не отдаём: сервер должен
 * просто не добавлять `ui`, а не присылать пустой массив.
 */
export function buildUiPayload(blocks: UiBlock[]): WidgetUiPayload | undefined {
  if (blocks.length === 0) return undefined
  if (blocks.length > MAX_UI_BLOCKS) {
    throw new Error(`ui supports at most ${MAX_UI_BLOCKS} blocks`)
  }
  return widgetUiPayloadSchema.parse({ ui_version: WIDGET_UI_VERSION, ui: blocks })
}

/** Проверка, что payload не раздувает ответ. Используется тестами и сервером. */
export function isUiPayloadWithinBudget(payload: WidgetUiPayload): boolean {
  return JSON.stringify(payload).length <= MAX_UI_PAYLOAD_BYTES
}

/** Мягкий разбор входящих блоков: виджет не должен падать из-за одного битого. */
export function parseUiBlocks(value: unknown): UiBlock[] {
  const parsed = uiBlocksSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

/** Мягкий разбор всего `ui`-конверта. */
export function parseWidgetUiPayload(value: unknown): WidgetUiPayload | null {
  const parsed = widgetUiPayloadSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
