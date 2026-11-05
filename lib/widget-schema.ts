import { z } from 'zod'
import type { WidgetLang } from './widget-config'

/**
 * Строгие серверные схемы виджета: тело POST /api/widget/chat, история диалога,
 * подтверждение Booking Canvas и аргументы инструментов LLM.
 *
 * Зачем отдельный модуль. До него проверки были размазаны и «мягкие»:
 * `parseArguments` молча возвращал `{}` на битом JSON, `stringField` молча
 * обрезал длинные значения, лишние ключи аргументов игнорировались, а история
 * проверялась самодельным фильтром. Модель (и клиент, который может подделать
 * историю) получала поведение «что непонятно — выкинем», из-за которого ошибка
 * всплывала позже и в другом месте.
 *
 * Правила модуля:
 *   1. Тело запроса — «strip»: лишние ключи верхнего уровня отбрасываются, а не
 *      превращаются в 400. Виджет живёт на чужих сайтах, и старый закэшированный
 *      `widget.js` не должен ломаться из-за нового поля.
 *   2. Аргументы инструментов — `.strict()`: лишний ключ означает, что модель
 *      поняла схему неправильно, и такой вызов опаснее, чем отказ. Модель
 *      получает русскую ошибку текстом и повторяет вызов.
 *   3. Длинные значения аргументов **отклоняются**, а не обрезаются: молчаливая
 *      обрезка скрывает от модели, что она прислала мусор.
 *   4. Форматы даты и времени (YYYY-MM-DD, HH:MM) остаются в семантических
 *      валидаторах lib/widget-agent.ts: их тексты — часть контракта с моделью и
 *      покрыты тестами. Схема проверяет форму, тип и длину.
 *   5. Модуль изоморфный (только zod), без `fs`, Supabase и сети: его импортируют
 *      и роут, и агент, и тесты.
 */

/* -------------------------------------------------------------------------- */
/* Общие пределы                                                              */
/* -------------------------------------------------------------------------- */

/** Публичный ключ виджета: он же ключ Map в лимитере, поэтому длина ограничена. */
export const MAX_API_KEY_LENGTH = 200
/** Сообщение клиента. Длиннее — спам или попытка раздуть счёт за токены. */
export const MAX_MESSAGE_LENGTH = 1000
/** id диалога: используется как id сессии для менеджера. */
export const MAX_DIALOG_ID_LENGTH = 120

/**
 * Сколько реплик истории уходит модели. Запись — короткий сценарий, а каждая
 * реплика стоит токенов: 10 последних хватает, чтобы понять контекст
 * («на 12:00», «а завтра?»), не оплачивая весь диалог.
 */
export const MAX_HISTORY_ITEMS = 10
/** Каждая реплика истории: длиннее модель не прочитает, а бюджет сгорит. */
export const MAX_HISTORY_TEXT = 1000
/**
 * Сколько реплик вообще разбираем до обрезки до MAX_HISTORY_ITEMS. Ограничение
 * стоит до сканирования: иначе клиент пришлёт сто тысяч «реплик» и заставит
 * сервер прогонять регулярки по каждой.
 */
const MAX_HISTORY_INPUT = 50

/** Язык интерфейса, выбранный посетителем. Совпадает с WidgetLang. */
const WIDGET_LANG_VALUES = ['ru', 'ka', 'en'] as const
const widgetLangSchema = z.enum(WIDGET_LANG_VALUES)

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const CLOCK_TIME_RE = /^\d{2}:\d{2}$/
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,64}$/

/* -------------------------------------------------------------------------- */
/* История диалога                                                            */
/* -------------------------------------------------------------------------- */

/** Предыдущие реплики без текущего сообщения. Ровно то, что ждёт модель. */
export type ChatHistoryItem = { role: 'user' | 'assistant'; text: string }

/**
 * Текст фиксированной длины: trim, затем обрезка. Используется там, где длину
 * задаёт человек (имя в форме, история из старого клиента): отказ 400 из-за
 * длинного ввода хуже, чем запись с обрезанным полем — так было и до схем.
 * Аргументы инструментов наоборот отклоняются: там молчаливая обрезка скрывает
 * от модели, что она прислала мусор.
 */
const cappedText = (max: number) => z.string().trim().transform((value) => value.slice(0, max))

/**
 * Одна реплика. `.strict()`: в контракте только роль и текст. Лишний ключ —
 * признак подделки формата, такую реплику не отдаём модели. Текст обрезается до
 * MAX_HISTORY_TEXT (прежнее поведение), но не отбрасывается: в реплике клиента
 * может быть телефон.
 */
export const historyItemSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    text: cappedText(MAX_HISTORY_TEXT).pipe(z.string().min(1)),
  })
  .strict()

/** Массив истории после разбора: не больше MAX_HISTORY_ITEMS реплик. */
export const historySchema = z.array(historyItemSchema).max(MAX_HISTORY_ITEMS)

/**
 * Разбор истории от клиента.
 *
 * Недоверенные данные: битые и лишние реплики **выбрасываются**, а не роняют
 * весь запрос — иначе подделанная история отключала бы консьержа. Берём
 * последние реплики: свежий контекст важнее начала разговора, и именно так
 * ведёт себя клиент (`public/widget.js`, `slice(-10)`).
 */
export function parseHistory(value: unknown): ChatHistoryItem[] {
  if (!Array.isArray(value)) return []

  const items: ChatHistoryItem[] = []
  for (const raw of value.slice(-MAX_HISTORY_INPUT)) {
    const parsed = historyItemSchema.safeParse(raw)
    if (!parsed.success) continue
    items.push({ role: parsed.data.role, text: parsed.data.text })
  }

  return items.slice(-MAX_HISTORY_ITEMS)
}

/* -------------------------------------------------------------------------- */
/* Подтверждение Booking Canvas                                               */
/* -------------------------------------------------------------------------- */

/**
 * `action: booking_confirm` — детерминированное подтверждение слота, при котором
 * LLM не вызывается. Поля приходят из виджета, поэтому сервер проверяет их сам,
 * теми же правилами, что были в parseBookingAction, но одной схемой.
 */
export const bookingActionSchema = z
  .object({
    type: z.literal('booking_confirm'),
    // Имя и услугу набирает человек в форме: длину обрезаем, как раньше.
    service: cappedText(120).pipe(z.string().min(2)),
    date: z.string().trim().regex(ISO_DATE_RE),
    time: z.string().trim().regex(CLOCK_TIME_RE),
    name: cappedText(120).pipe(z.string().min(2)),
    phone: cappedText(60).refine((value) => value.replace(/\D/g, '').length >= 6),
    idempotency_key: z.string().trim().regex(IDEMPOTENCY_KEY_RE),
    /**
     * Неизвестный язык — не повод отказывать в записи: старые клиенты его не
     * шлют. `.catch` повторяет прежнее поведение «не ru/ka/en → ru».
     */
    lang: widgetLangSchema.catch('ru'),
  })
  .strict()

export type BookingActionInput = z.infer<typeof bookingActionSchema>

export function parseBookingAction(value: unknown): BookingActionInput | null {
  const parsed = bookingActionSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/* -------------------------------------------------------------------------- */
/* Тело запроса                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Тело POST /api/widget/chat.
 *
 * Поля, которые не описаны здесь, отбрасываются (поведение zod по умолчанию,
 * зафиксировано `.strip()`): публичный ключ лежит в HTML чужого сайта, и
 * сторонние сниппеты присылают свои поля. Валидируются только те, что реально
 * влияют на работу: ключ, сообщение, id диалога, история, действие и язык.
 */
export const chatRequestSchema = z
  .object({
    api_key: z.preprocess(
      (value) => (typeof value === 'string' ? value.trim() : value),
      z.string().min(1).max(MAX_API_KEY_LENGTH),
    ),
    /**
     * Не строка — считаем пустым сообщением, как раньше: старый виджет мог
     * прислать `null`, и это не повод отвечать 500. Слишком длинное — ошибка:
     * молча обрезать вопрос клиента значит ответить не на него.
     */
    message: z.preprocess(
      (value) => (typeof value === 'string' ? value : ''),
      z.string().max(MAX_MESSAGE_LENGTH),
    ),
    /** id диалога нормализуется, а не отклоняется: это лишь метка сессии. */
    dialog_id: z.preprocess(
      (value) =>
        typeof value === 'string'
          ? value.trim().slice(0, MAX_DIALOG_ID_LENGTH) || undefined
          : undefined,
      z.string().optional(),
    ),
    /** Разбор истории — в parseHistory: невалидные реплики отбрасываются. */
    history: z.preprocess(
      (value) => (Array.isArray(value) ? value : undefined),
      z.array(z.unknown()).optional(),
    ),
    /** Валидируется отдельно, чтобы сохранить прежний текст ошибки роута. */
    action: z.unknown().optional(),
    /** Неизвестный язык игнорируется: без выбора работает «язык вопроса». */
    lang: z.preprocess(
      (value) => (value === 'ru' || value === 'ka' || value === 'en' ? value : undefined),
      widgetLangSchema.optional(),
    ),
  })
  .strip()

export type ParsedChatRequest = {
  /** Публичный ключ виджета: проверен и обрезан по краям. */
  apiKey: string
  /** Текущее сообщение клиента. Пустое, если пришло валидное `action`. */
  message: string
  /** id диалога; undefined — роут построит fallback по ключу и IP. */
  dialogId?: string
  /** Сырая история: разбирается в parseHistory и сканируется в scanHistory. */
  history: unknown
  /** Разобранное подтверждение слота или null, если действия нет. */
  action: BookingActionInput | null
  /** Выбранный язык интерфейса; undefined — «язык ответа = язык вопроса». */
  lang?: WidgetLang
}

export type ParsedChatRequestResult =
  | { ok: true; request: ParsedChatRequest }
  | { ok: false; error: string }

/**
 * Разбор тела запроса.
 *
 * Тексты ошибок совпадают с прежними (роут отвечает ими же с кодом 400):
 * виджет и старые клиенты на них не завязаны, но документация и логи — да.
 * Порядок проверок повторяет исходный: сначала обязательность api_key/сообщения,
 * потом валидность действия — иначе невалидный `action` без сообщения получал бы
 * не тот текст.
 */
export function parseChatRequest(body: unknown): ParsedChatRequestResult {
  const parsed = chatRequestSchema.safeParse(body ?? {})
  if (!parsed.success) {
    return { ok: false, error: describeRequestIssues(parsed.error.issues) }
  }

  const rawAction: unknown = parsed.data.action
  // Falsy action (0, '', null) считается отсутствующим — как в прежней проверке
  // `action ? parseBookingAction(action) : null`.
  const action = rawAction ? parseBookingAction(rawAction) : null

  if (!parsed.data.message.trim() && !action) {
    return { ok: false, error: 'api_key и message или action обязательны' }
  }

  if (rawAction && !action) {
    return { ok: false, error: 'Некорректное действие подтверждения' }
  }

  return {
    ok: true,
    request: {
      apiKey: parsed.data.api_key,
      message: parsed.data.message,
      dialogId: parsed.data.dialog_id,
      history: parsed.data.history,
      action,
      lang: parsed.data.lang,
    },
  }
}

/** Структурный вид zod-issue: модуль не зависит от внутренних типов версии. */
type IssueLike = {
  code?: string
  path?: ReadonlyArray<PropertyKey>
  keys?: ReadonlyArray<string>
  maximum?: number | bigint
}

function firstPathField(issue: IssueLike): string {
  return issue.path && issue.path.length > 0 ? String(issue.path[0]) : ''
}

/**
 * Тексты для тела запроса. Единственные осмысленные ошибки здесь — api_key и
 * слишком длинное сообщение; всё остальное — «некорректные параметры».
 */
function describeRequestIssues(issues: ReadonlyArray<IssueLike>): string {
  for (const issue of issues) {
    if (firstPathField(issue) === 'api_key') {
      return issue.code === 'too_big'
        ? 'Некорректный api_key'
        : 'api_key и message или action обязательны'
    }
  }

  for (const issue of issues) {
    if (firstPathField(issue) === 'message' && issue.code === 'too_big') {
      return `Сообщение слишком длинное: максимум ${MAX_MESSAGE_LENGTH} символов`
    }
  }

  return 'Некорректные параметры запроса'
}

/* -------------------------------------------------------------------------- */
/* Аргументы инструментов                                                     */
/* -------------------------------------------------------------------------- */

/** Обязательное строковое поле: пустое — то же, что отсутствующее. */
const requiredText = (max: number) => z.string().trim().min(1).max(max)

/**
 * Необязательное поле. `null` от провайдера (модели любят присылать его вместо
 * отсутствующего ключа) превращается в пустую строку, но слишком длинное
 * значение по-прежнему отклоняется — обрезка скрыла бы от модели ошибку.
 */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => value ?? '')

/* Формы аргументов повторяют JSON Schema инструментов из lib/widget-agent.ts. */

export const bookAppointmentArgsSchema = z
  .object({
    name: requiredText(120),
    phone: requiredText(60),
    date: requiredText(40),
    time: requiredText(20),
    service: requiredText(160),
  })
  .strict()

export const requestLeadArgsSchema = z
  .object({
    name: requiredText(120),
    phone: requiredText(60),
    goal: requiredText(160),
  })
  .strict()

export const bookRoomArgsSchema = z
  .object({
    check_in_date: requiredText(40),
    check_out_date: requiredText(40),
    guests: requiredText(20),
    phone: requiredText(60),
  })
  .strict()

export const bookTableArgsSchema = z
  .object({
    date: requiredText(40),
    time: requiredText(20),
    guests: requiredText(20),
    name: requiredText(120),
    phone: requiredText(60),
  })
  .strict()

export const bookSlotArgsSchema = z
  .object({
    service: requiredText(160),
    date: requiredText(40),
    time: requiredText(20),
    name: requiredText(120),
    phone: requiredText(60),
    resource: optionalText(120),
    guests: optionalText(20),
    notes: optionalText(200),
  })
  .strict()

export const requestQuoteArgsSchema = z
  .object({
    service: requiredText(160),
    details: requiredText(300),
    phone: requiredText(60),
    name: optionalText(120),
  })
  .strict()

export const transferArgsSchema = z
  .object({
    /**
     * Причина необязательна: если модель её не прислала, runToolLoop подставит
     * текст клиента. `.catch('')` сохраняет это поведение — терять эскалацию
     * из-за пустого поля нельзя.
     */
    reason: z.string().trim().max(300).catch(''),
  })
  .strict()

export const widgetToolNames = [
  'book_appointment',
  'book_room',
  'book_table',
  'book_slot',
  'request_quote',
  'request_lead',
  'transfer_to_human',
] as const

export type WidgetToolName = (typeof widgetToolNames)[number]

/** Русские названия полей: ошибка инструмента уходит модели, а не в UI. */
const TOOL_FIELD_LABELS: Record<string, string> = {
  name: 'имя',
  phone: 'телефон',
  date: 'дата',
  time: 'время',
  service: 'услуга',
  goal: 'цель',
  details: 'детали',
  guests: 'число гостей',
  check_in_date: 'дата заезда',
  check_out_date: 'дата выезда',
  resource: 'мастер',
  notes: 'пожелания',
  reason: 'причина',
}

type ToolSpec = {
  readonly fields: readonly string[]
  readonly schema: z.ZodType
  /** Подсказка про свободные окна — только там, где они реально есть. */
  readonly slotHint?: boolean
}

const TOOL_SPECS: Record<WidgetToolName, ToolSpec> = {
  book_appointment: {
    fields: ['name', 'phone', 'date', 'time', 'service'],
    schema: bookAppointmentArgsSchema,
    slotHint: true,
  },
  book_room: {
    fields: ['check_in_date', 'check_out_date', 'guests', 'phone'],
    schema: bookRoomArgsSchema,
  },
  book_table: {
    fields: ['date', 'time', 'guests', 'name', 'phone'],
    schema: bookTableArgsSchema,
  },
  book_slot: {
    fields: ['service', 'date', 'time', 'name', 'phone', 'resource', 'guests', 'notes'],
    schema: bookSlotArgsSchema,
  },
  request_quote: {
    fields: ['service', 'details', 'phone', 'name'],
    schema: requestQuoteArgsSchema,
  },
  request_lead: {
    fields: ['name', 'phone', 'goal'],
    schema: requestLeadArgsSchema,
  },
  transfer_to_human: {
    fields: ['reason'],
    schema: transferArgsSchema,
  },
}

export function isWidgetToolName(name: string): name is WidgetToolName {
  return Object.prototype.hasOwnProperty.call(TOOL_SPECS, name)
}

/**
 * Имена полей инструмента.
 *
 * Единственный источник правды о том, какие ключи допустимы. Нужен политике
 * (`lib/tool-policy.ts`), чтобы посчитать лишние ключи для аудита: текст ошибки
 * `describeToolIssues` содержит их же, но разбирать текст ошибки регуляркой
 * значило бы завести второй парсер того же формата.
 */
export function toolFieldNames(name: WidgetToolName): readonly string[] {
  return TOOL_SPECS[name].fields
}

export type ToolParseResult =
  | { ok: true; args: Record<string, unknown> }
  | { ok: false; error: string }

/**
 * Аргументы вызова инструмента. Модель присылает их JSON-строкой; битый JSON —
 * не повод падать: модель получает ошибку текстом и повторяет вызов, как и с
 * любым другим невалидным аргументом.
 *
 * Возвращает `Record<string, unknown>`, потому что дальше семантические
 * валидаторы (`appointmentFromArgs` и родственные) нормализуют даты, время и
 * проверяют слот; схема отвечает только за форму, типы, длины и лишние ключи.
 */
export function parseToolArgs(name: WidgetToolName, raw: unknown): ToolParseResult {
  const args = readToolArguments(raw)
  if (!args) {
    return {
      ok: false,
      error: `Не удалось прочитать аргументы инструмента ${name}: ожидался JSON-объект. Вызови инструмент снова с корректным JSON.`,
    }
  }

  const parsed = TOOL_SPECS[name].schema.safeParse(args)
  if (!parsed.success) {
    return { ok: false, error: describeToolIssues(name, parsed.error.issues) }
  }

  return { ok: true, args: parsed.data as Record<string, unknown> }
}

/**
 * JSON-строка от модели или уже разобранный объект (canvas, тесты).
 *
 * Экспортируется, чтобы политика (`lib/tool-policy.ts`) разбирала аргументы один
 * раз: посчитать по ним ключи для аудита, а потом отдать тот же объект в
 * `parseToolArgs`. Второй парсер этого формата разошёлся бы с первым.
 */
export function readToolArguments(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!text) return {}
    try {
      const parsed: unknown = JSON.parse(text)
      return isPlainObject(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  return isPlainObject(raw) ? raw : null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function fieldLabel(name: string): string {
  return TOOL_FIELD_LABELS[name] ?? name
}

function unique(values: string[]): string[] {
  const result: string[] = []
  for (const value of values) {
    if (result.indexOf(value) === -1) result.push(value)
  }
  return result
}

/**
 * Ошибка инструмента на русском: модель должна понять, что исправить, и спросить
 * недостающее у клиента, а не повторять тот же вызов. Тексты про недостающие
 * поля совпадают с семантическими валидаторами (`appointmentFromArgs`), чтобы
 * поведение через цикл инструментов и через Canvas не расходилось.
 */
function describeToolIssues(name: WidgetToolName, issues: ReadonlyArray<IssueLike>): string {
  const extra: string[] = []
  const missing: string[] = []
  const tooLong: string[] = []

  for (const issue of issues) {
    const field = firstPathField(issue)

    if (issue.code === 'unrecognized_keys') {
      extra.push(...(issue.keys ?? []))
      continue
    }

    if (issue.code === 'too_big') {
      tooLong.push(`${fieldLabel(field)}: максимум ${String(issue.maximum ?? '?')} символов`)
      continue
    }

    // invalid_type — поле отсутствует или не строка; too_small — пустая строка.
    missing.push(fieldLabel(field))
  }

  const parts: string[] = []

  if (extra.length > 0) {
    parts.push(
      `Лишние поля: ${unique(extra).join(', ')}. Вызови инструмент заново только с полями: ${TOOL_SPECS[name].fields.join(', ')}.`,
    )
  }

  if (missing.length > 0) {
    const timeHint =
      TOOL_SPECS[name].slotHint && missing.indexOf('время') !== -1
        ? 'Время обязательно: спроси, когда клиенту удобно, и предложи свободные окна из блока ДОСТУПНОЕ ВРЕМЯ. '
        : ''
    parts.push(
      `Не хватает полей: ${unique(missing).join(', ')}. ${timeHint}Спроси их у клиента и только потом вызывай инструмент снова.`,
    )
  }

  if (tooLong.length > 0) {
    parts.push(
      `Слишком длинные значения: ${unique(tooLong).join('; ')}. Сократи их и вызови инструмент снова.`,
    )
  }

  return parts.length > 0
    ? parts.join(' ')
    : `Аргументы инструмента ${name} не прошли проверку. Вызови инструмент снова корректно.`
}
