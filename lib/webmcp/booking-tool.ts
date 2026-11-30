import { z } from 'zod'

import { isIsoDate, type Availability } from '../booking'
import type { WidgetLang } from '../widget-config'
import { buildBookingCanvas, type BookingCanvasBlock, type CanvasMode } from '../widget-ui'

/**
 * Контракт инструмента `mono_prepare_booking` — единственный источник правды.
 *
 * Чем он отличается от `book_appointment` в консьерже. Тот инструмент создаёт
 * заявку из диалога, и его вызывает наша же модель. Здесь — браузерный агент
 * пользователя, и он **не пишет**: инструмент открывает ту же панель записи с
 * уже заполненными полями и отдаёт свободные окна. Подтверждение остаётся
 * кликом человека в панели, то есть на существующем deterministic-пути
 * (`booking_confirm` → `handleBookingAction`). Поэтому `readOnlyHint: true` —
 * это правда, а не маркетинг: инструмент не создаёт бронь, заявку или pass.
 *
 * Почему описание отдаётся клиенту через `/api/widget/config`, а не вшито в
 * `public/widget.js`. Скрипт версионируется и кэшируется на чужих сайтах;
 * вшитая копия схемы разошлась бы с сервером на первой же правке полей. Сервер
 * присылает дескриптор в конфиге — виджет только регистрирует то, что получил.
 *
 * Язык описания — английский: его читает модель-агент, а не посетитель.
 * Пользователю агент перескажет на его языке. Короткие реплики для панели
 * (`PREPARE_REPLY`) остаются локализованными: их видит человек в чате.
 */

export const PREPARE_TOOL_NAME = 'mono_prepare_booking'

export const PREPARE_TOOL_DESCRIPTION =
  'Opens the booking panel for this company with the service, preferred date/time and contact details filled in, and returns the next free slots. It does NOT create a booking: the visitor confirms in the panel. Use when the user wants to book an appointment or asks for available times.';

/**
 * JSON Schema для `registerTool`. Ровно те же правила, что у zod-схемы ниже.
 * Даты и время — простые строки: строгая проверка на сервере, агенту достаточно
 * подсказки формата в описании поля.
 */
export const PREPARE_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    service: {
      type: 'string',
      description: 'Service or treatment the visitor wants, in their own words',
    },
    date: {
      type: 'string',
      description: 'Preferred date as YYYY-MM-DD. Omit to let the visitor pick',
    },
    time: {
      type: 'string',
      description: 'Preferred time as HH:MM in the company timezone',
    },
    name: {
      type: 'string',
      description: 'Visitor name, if already known',
    },
    phone: {
      type: 'string',
      description: 'Visitor phone in any format, if already known',
    },
  },
  required: ['service'],
  additionalProperties: false,
} as const

/**
 * Аннотации. `readOnlyHint: true` — инструмент не меняет состояние; он открывает
 * видимую панель и читает сетку. `consequentialHint: false` по той же причине:
 * необратимое действие делает человек кнопкой, а не агент.
 */
export const PREPARE_ANNOTATIONS = {
  readOnlyHint: true,
  untrustedContentHint: false,
  consequentialHint: false,
} as const

/** Потолок вывода инструмента: тот же бюджет, что у остальных инструментов. */
export const PREPARE_MAX_OUTPUT_CHARS = 1500

/** Сколько дней и окон отдаём агенту: остальное он всё равно не перескажет. */
export const PREPARE_MAX_DAYS = 3
export const PREPARE_MAX_TIMES = 6

/** Время в формате HH:MM: тот же шаблон, что у canvas-схемы. */
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Валидация аргументов. `.strict()` — лишнее поле от агента должно стать
 * ошибкой инструмента, а не тихо уехать в сервер.
 */
export const prepareArgsSchema = z
  .object({
    service: z.string().trim().min(2, 'service is required').max(120),
    date: z
      .string()
      .trim()
      .refine((value) => isIsoDate(value), 'date must be YYYY-MM-DD')
      .optional(),
    time: z
      .string()
      .trim()
      .regex(CLOCK_TIME, 'time must be HH:MM')
      .optional(),
    name: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(60).optional(),
  })
  .strict()

export type PrepareArgs = z.infer<typeof prepareArgsSchema>

/**
 * Реплика над панелью. Три коротких строки, а не общий словарь: их видит
 * человек ровно в одном месте, и заводить ради них отдельный i18n-модуль
 * дороже, чем держать рядом с контрактом.
 */
const PREPARE_REPLY: Record<WidgetLang, { ready: string; noSlots: string }> = {
  ru: {
    ready: 'Выберите время — данные уже заполнены.',
    noSlots: 'Свободных окон сейчас нет. Оставьте телефон — администратор предложит время.',
  },
  en: {
    ready: 'Pick a time — your details are already filled in.',
    noSlots: 'No free slots right now. Leave your phone and the manager will suggest a time.',
  },
  ka: {
    ready: 'აირჩიეთ დრო — მონაცემები უკვე შევსებულია.',
    noSlots: 'თავისუფალი დრო ახლა არ არის. დატოვეთ ტელეფონი — ადმინისტრატორი შემოგთავაზებთ დროს.',
  },
}

/** Что уходит в виджет: тот же UI-блок, что рисует чат, и короткая реплика. */
export interface PreparePayload {
  ui: BookingCanvasBlock[]
  slots: Array<{ date: string; times: string[] }>
  reply: string
}

/**
 * Собирает ответ prepare-роута из готовой сетки.
 *
 * Пустая сетка — не ошибка: инструмент отвечает «окон нет», панель не
 * открывается, но человек видит реплику с предложением оставить телефон.
 * Canvas без слотов построить нельзя (buildBookingCanvas бросит), поэтому
 * ветка отдельная, а не try/catch.
 */
export function buildPreparePayload(input: {
  availability: Availability
  mode: CanvasMode
  lang: WidgetLang
  args: PrepareArgs
}): PreparePayload {
  const copy = PREPARE_REPLY[input.lang] ?? PREPARE_REPLY.ru

  if (input.availability.days.length === 0) {
    return { ui: [], slots: [], reply: copy.noSlots }
  }

  const canvas = buildBookingCanvas({
    availability: input.availability,
    mode: input.mode,
    lang: input.lang,
    service: { name: input.args.service },
    prefill: { name: input.args.name, phone: input.args.phone },
    selection: { date: input.args.date, time: input.args.time },
  })

  return {
    ui: [canvas],
    slots: compactSlots(input.availability),
    reply: copy.ready,
  }
}

/** Первые дни и окна — агенту, а не в UI: canvas уже содержит полную сетку. */
function compactSlots(availability: Availability): Array<{ date: string; times: string[] }> {
  return availability.days
    .filter((day) => day.slots.length > 0)
    .slice(0, PREPARE_MAX_DAYS)
    .map((day) => ({ date: day.date, times: day.slots.slice(0, PREPARE_MAX_TIMES) }))
}

/**
 * Компактный вывод инструмента: что открылось и какие окна есть.
 *
 * `panel: 'opened'` вместо «booked» — намеренно: агент не должен решить, что
 * запись уже создана, и сказать об этом пользователю.
 */
export function compactPrepareOutput(input: {
  args: PrepareArgs
  payload: PreparePayload
}): string {
  const selected: Record<string, string> = {}
  if (input.args.date) selected.date = input.args.date
  if (input.args.time) selected.time = input.args.time

  const base = {
    ok: true,
    service: input.args.service,
    panel: input.payload.ui.length > 0 ? 'opened' : 'not_opened',
    days: input.payload.slots,
    ...(Object.keys(selected).length > 0 ? { selected } : {}),
    ...(input.payload.ui.length === 0
      ? { note: 'No free slots; the visitor was asked to leave a phone.' }
      : { note: 'The visitor must confirm the booking in the panel.' }),
  }

  const text = JSON.stringify(base)
  if (text.length <= PREPARE_MAX_OUTPUT_CHARS) return text

  // Страховка бюджета: сетка уже урезана, но финальный URL/услуга могут быть
  // длинными. Отдаём валидный объект без окон, а не обрезанный JSON.
  return JSON.stringify({
    ok: true,
    service: input.args.service.slice(0, 120),
    panel: base.panel,
    days: [],
    truncated: true,
    note: base.note,
  })
}

/** Дескриптор для `/api/widget/config`: виджет регистрирует ровно это. */
export function prepareToolDescriptor(): {
  enabled: true
  tools: Array<{
    name: string
    description: string
    inputSchema: typeof PREPARE_INPUT_SCHEMA
    annotations: typeof PREPARE_ANNOTATIONS
  }>
} {
  return {
    enabled: true,
    tools: [
      {
        name: PREPARE_TOOL_NAME,
        description: PREPARE_TOOL_DESCRIPTION,
        inputSchema: PREPARE_INPUT_SCHEMA,
        annotations: PREPARE_ANNOTATIONS,
      },
    ],
  }
}
