import OpenAI from 'openai'
import type {
  ChatCompletionMessageParam,
  ChatCompletionMessageToolCall,
  ChatCompletionTool,
} from 'openai/resources/chat/completions'

/**
 * Агентная часть AI-виджета: Tool Calling + Human-in-the-Loop.
 *
 * До этого модуля консьерж умел только текст и «форму записи» JSON-ом в ответе.
 * JSON — хрупкий контракт: модель могла добавить пояснение, обернуть его в
 * markdown или перепутать поле, и виджет показывал пациенту сырой объект вместо
 * ответа. Tool Calling переносит решение в схему, которую проверяет провайдер:
 *
 *   book_appointment(name, phone, date, service) — запись на приём;
 *   transfer_to_human(reason)                    — перевод на менеджера.
 *
 * Модуль намеренно не знает, куда сохранять заявку и в какой Telegram-чат
 * писать: это решает роут (/api/widget/chat), у которого есть Supabase,
 * клиентский chat_id и файловый фолбэк. Здесь только вызов модели, валидация
 * аргументов и цикл «tool_call → результат инструмента → финальный ответ».
 */

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'

/** Основная модель виджета: есть в каталоге OpenRouter, поддерживает tools. */
const OPENROUTER_MODEL = 'deepseek/deepseek-chat'

/**
 * Бесплатная модель-страховка для демо. У неё поддержка tools не гарантирована,
 * поэтому при ошибке «tools not supported» агент переходит в текстовый режим.
 * Переопределяется WIDGET_FREE_MODEL: у бесплатных моделей OpenRouter часто
 * меняются лимиты, и менять модель через env быстрее, чем через деплой.
 */
const FREE_FALLBACK_MODEL = process.env.WIDGET_FREE_MODEL || 'recursive/flint-v1.0:free'

/**
 * Лимит бесплатной модели. Она тратит заметную часть бюджета на reasoning, и
 * при 1024 токенах ответ приходил пустым (`finish_reason: length`). Платить за
 * неё не нужно, поэтому экономим не на лимите, а на количестве вызовов.
 */
const FREE_FALLBACK_MAX_TOKENS = 4096

/** Сколько раундов «модель → инструмент → модель» допускаем за один запрос. */
const MAX_TOOL_ROUNDS = 3

/** История диалога от виджета. Больше 12 реплик не нужно: запись — короткий сценарий. */
const MAX_HISTORY_ITEMS = 12

export type ChatHistoryItem = { role: 'user' | 'assistant'; text: string }

export type Appointment = {
  name: string
  phone: string
  date: string
  service: string
}

/** Что агент вернул роуту. Роут превращает это в JSON для виджета. */
export type AgentOutcome =
  | { type: 'reply'; reply: string }
  | { type: 'booking_form'; reply: string; service: string }
  | { type: 'booking_card'; reply: string; appointment: Appointment }
  | { type: 'human_escalation'; reply: string; reason: string }

export type AgentCallbacks = {
  /**
   * Сохранить заявку (landing_leads/файл) и уведомить Telegram. `ok: false`
   * возвращается, когда не сработал ни один канал: тогда модель получает
   * результат инструмента с ошибкой и честно просит клиента попробовать ещё.
   */
  onBookAppointment: (appointment: Appointment) => Promise<{ ok: boolean; error?: string }>
  /** Поставить сессию в «Ожидает менеджера» и отправить уведомление. */
  onTransferToHuman: (reason: string) => Promise<void>
}

export type AgentInput = AgentCallbacks & {
  name: string
  knowledge: string
  knowledgeKa?: string
  message: string
  /** Предыдущие реплики без текущего сообщения — нужны, чтобы собрать имя и телефон. */
  history?: ChatHistoryItem[]
  /** Демо-клиентам можно отдать запрос бесплатной модели при нулевом балансе. */
  allowFreeFallback?: boolean
}

/**
 * Явная просьба позвать человека. Используется не вместо модели, а как страховка:
 *  - такой запрос обходит фильтр релевантности Jev (иначе «Хочу к человеку»
 *    могло быть отсеяно как офтоп и до агента бы не дошло);
 *  - если провайдер не умеет tools, перевод выполняется детерминированно.
 */
export function isEscalationRequest(text: string): boolean {
  return /(менеджер|администратор|оператор|живой\s+человек|к\s+человеку|позов|соедин|перевед|перезвон|позвон|human|manager|operator|real\s+person|ადამიან|მენეჯერ|ოპერატორ|დაკავშირ)/i.test(
    text,
  )
}

/** Язык вопроса по алфавиту — модель не должна отвечать на языке базы знаний. */
export function detectLanguage(text: string): 'грузинский' | 'русский' | 'английский' {
  if (/[\u10D0-\u10FF]/.test(text)) return 'грузинский'
  if (/[а-яё]/i.test(text)) return 'русский'
  return 'английский'
}

/** Дата и время в Тбилиси: без неё «завтра» модель трактует от даты обучения. */
function tbilisiNow(): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tbilisi',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(new Date())
}

function systemPromptFor(
  name: string,
  knowledge: string,
  knowledgeKa: string | undefined,
  questionLanguage: string,
): string {
  const georgianBlock = knowledgeKa
    ? `\n\nИнформация на грузинском (используй ТОЛЬКО если вопрос на грузинском; не цитируй её в ответе на другом языке):\n${knowledgeKa}`
    : ''

  return `Ты консьерж компании ${name}.

ГЛАВНОЕ ПРАВИЛО: язык ответа = язык вопроса. Язык текущего вопроса: ${questionLanguage}. Ответь на ${questionLanguage}. Не переключайся на другой язык, даже если часть базы знаний написана на нём. Если язык вопроса неочевиден — отвечай по-русски.

Текущая дата и время (Тбилиси): ${tbilisiNow()}. Относительные даты («завтра», «в пятницу», «сегодня вечером») считай от этой даты и передавай в инструмент в формате YYYY-MM-DD.

Информация о нас (русский): ${knowledge}.${georgianBlock}

Отвечай на вопросы, используя ТОЛЬКО эту информацию. Цены называй в лари (GEL / ლარი) так, как они записаны в базе знаний.

У тебя есть два инструмента.

1. book_appointment(name, phone, date, service) — оформить запись на приём.
   • Вызывай его ТОЛЬКО когда известны все четыре поля: имя, телефон, дата и услуга. Недостающие поля спроси у клиента обычным текстом и НЕ вызывай инструмент. Не придумывай телефон, дату или имя.
   • Как только в диалоге есть все четыре поля (включая дату, названную ранее, например «завтра»), СРАЗУ вызывай book_appointment. Не задавай подтверждающих вопросов и не проси время визита: заявку подтвердит администратор.
   • Если клиент говорит «завтра» — сам подставь конкретную дату (YYYY-MM-DD), не спрашивай её ещё раз.
   • Если дата по базе нерабочая, не отказывай в записи и не переноси её сам: оформи заявку на названную дату, администратор согласует время.
   • service — на языке клиента, коротко, как в базе знаний.
   • После успешного вызова не повторяй данные списком: карточку заявки покажет интерфейс.

2. transfer_to_human(reason) — перевести диалог на живого менеджера.
   • Вызывай сразу, если клиент просит человека, менеджера, администратора или врача, если он жалуется, злится или вопрос выходит за пределы базы знаний.
   • reason — короткая причина на языке клиента.

Никогда не выводи JSON или служебные объекты в обычном ответе: для записи и перевода есть инструменты.`
}

/** Промпт текстового режима — только если провайдер не умеет tools. */
function fallbackPromptFor(base: string): string {
  return `${base}

Инструменты сейчас недоступны. Если клиент явно просит записаться (а не просто спрашивает цену или часы) и сообщил имя и телефон, верни ТОЛЬКО JSON без текста вокруг: {"type": "booking_form", "service": "название услуги"}. В остальных случаях отвечай обычным текстом.`
}

const TOOLS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'book_appointment',
      description:
        'Оформить запись клиента на приём. Вызывай только когда известны имя, телефон, дата и услуга; недостающее сначала спроси у клиента.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Имя клиента' },
          phone: { type: 'string', description: 'Телефон клиента в любом формате' },
          date: {
            type: 'string',
            description: 'Дата визита в формате YYYY-MM-DD. «Завтра» уже преобразована в конкретную дату.',
          },
          service: { type: 'string', description: 'Услуга или товар, на который записывают клиента' },
        },
        required: ['name', 'phone', 'date', 'service'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'transfer_to_human',
      description:
        'Перевести диалог на живого менеджера. Вызывай, когда клиент просит человека/администратора/врача, жалуется или вопрос вне базы знаний.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string', description: 'Краткая причина перевода на языке клиента' },
        },
        required: ['reason'],
        additionalProperties: false,
      },
    },
  },
]

/** booking_form из текста — совместимость со старым контрактом и текстовым фолбэком. */
export function parseBookingForm(reply: string): { type: 'booking_form'; service: string } | null {
  const cleaned = reply
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

  if (!cleaned.startsWith('{')) return null

  try {
    const data = JSON.parse(cleaned)
    if (data && data.type === 'booking_form') {
      const service =
        typeof data.service === 'string' && data.service.trim()
          ? data.service.trim().slice(0, 120)
          : 'Консультация'
      return { type: 'booking_form', service }
    }
  } catch {
    // не JSON — пусть уходит обычным текстом
  }

  return null
}

/** Убирает JSON формы из текстового ответа, чтобы пациент не видел сырой объект. */
export function stripBookingJson(reply: string): string {
  return reply
    .replace(/```(?:json)?/gi, '')
    .replace(/\{[^{}]*"type"\s*:\s*"booking_form"[^{}]*\}/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function sanitizeHistory(history: ChatHistoryItem[] | undefined): ChatHistoryItem[] {
  if (!Array.isArray(history)) return []

  return history
    .filter(
      (item): item is ChatHistoryItem =>
        Boolean(item) &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.text === 'string' &&
        item.text.trim().length > 0,
    )
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => ({ role: item.role, text: item.text.trim().slice(0, 1000) }))
}

function parseArguments(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function stringField(args: Record<string, unknown>, key: string, max: number): string {
  const value = args[key]
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** Проверка аргументов book_appointment. Возвращает ошибку для модели или запись. */
function appointmentFromArgs(args: Record<string, unknown>):
  | { ok: true; appointment: Appointment }
  | { ok: false; error: string } {
  const name = stringField(args, 'name', 120)
  const phone = stringField(args, 'phone', 60)
  const date = stringField(args, 'date', 40)
  const service = stringField(args, 'service', 160)

  const missing: string[] = []
  if (!name) missing.push('имя')
  if (!phone) missing.push('телефон')
  if (!date) missing.push('дата')
  if (!service) missing.push('услуга')

  if (missing.length) {
    return {
      ok: false,
      error: `Не хватает полей: ${missing.join(', ')}. Спроси их у клиента и только потом вызывай инструмент снова.`,
    }
  }

  if (phone.replace(/\D/g, '').length < 6) {
    return { ok: false, error: 'Телефон выглядит некорректно. Попроси клиента уточнить номер.' }
  }

  return { ok: true, appointment: { name, phone, date, service } }
}

function bookingReply(language: string, appointment: Appointment): string {
  if (language === 'грузинский') {
    return `მზადაა! დაგიწერეთ: ${appointment.service}, ${appointment.date}. დაგიკავშირდებით დასადასტურებლად.`
  }
  if (language === 'английский') {
    return `Done! You are booked for ${appointment.service} on ${appointment.date}. We will contact you to confirm.`
  }
  return `Готово! Записал вас: ${appointment.service}, ${appointment.date}. Мы свяжемся с вами для подтверждения.`
}

export function transferReplyText(language: string): string {
  if (language === 'грузинский') {
    return 'თქვენს კითხვას ადმინისტრატორს გადავცემ. ის მალე დაგიკავშირდებათ.'
  }
  if (language === 'английский') {
    return 'I am passing your question to a human administrator. They will join shortly.'
  }
  return 'Передаю ваш вопрос администратору. Он подключится к диалогу в ближайшее время.'
}

/** Один вызов OpenRouter. Ошибку пробрасывает — решение принимает вызывающий. */
async function callModel(
  apiKey: string,
  messages: ChatCompletionMessageParam[],
  model: string,
  maxTokens: number,
  withTools: boolean,
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  const openai = new OpenAI({ apiKey, baseURL: OPENROUTER_BASE_URL })

  // tool_choice и parallel_tool_calls не передаём: часть бесплатных моделей
  // OpenRouter их не поддерживает, и запрос падает вместо вызова инструмента.
  // auto — поведение по умолчанию, когда tools переданы.
  return openai.chat.completions.create({
    model,
    messages,
    ...(withTools ? { tools: TOOLS } : {}),
    temperature: 0.7,
    max_tokens: maxTokens,
  })
}

/**
 * Вызов с лестницей лимитов: OpenRouter отвечает 402, если баланса не хватает
 * даже на max_tokens. Спускаемся по ступеням, а при полном нуле для демо
 * пробуем бесплатную модель.
 */
async function callWithLadder(
  apiKey: string,
  messages: ChatCompletionMessageParam[],
  options: { allowFreeFallback?: boolean; withTools: boolean },
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  const ladder = [500, 220, 120]
  let lastError: unknown
  let creditError = false

  for (let step = 0; step < ladder.length; step += 1) {
    try {
      return await callModel(apiKey, messages, OPENROUTER_MODEL, ladder[step], options.withTools)
    } catch (error) {
      lastError = error
      const text = error instanceof Error ? error.message : String(error)
      if (!/credits|max_tokens|402|prompt tokens limit/i.test(text)) throw error
      creditError = true
    }
  }

  if (creditError && options.allowFreeFallback) {
    console.warn('[widget/agent] paid model out of credits, trying free fallback')
    return callModel(apiKey, messages, FREE_FALLBACK_MODEL, FREE_FALLBACK_MAX_TOKENS, options.withTools)
  }

  throw lastError
}

function textOutcome(content: string): AgentOutcome {
  const booking = parseBookingForm(content)
  const clean = stripBookingJson(content)
  if (booking) return { type: 'booking_form', reply: clean, service: booking.service }
  return { type: 'reply', reply: clean || content.trim() || 'Извините, я не могу ответить на этот вопрос.' }
}

/**
 * Основной агентный цикл.
 *
 * Модель либо отвечает текстом, либо просит инструмент. Вызов book_appointment
 * с неполными аргументами не роняет запрос: модель получает ошибку инструмента
 * и задаёт клиенту недостающий вопрос. Успешная запись сразу превращается в
 * карточку — второй платный вызов не нужен.
 */
export async function runWidgetAgent(input: AgentInput, apiKey: string): Promise<AgentOutcome> {
  const language = detectLanguage(input.message)
  const prompt = systemPromptFor(input.name, input.knowledge, input.knowledgeKa, language)

  const historyMessages: ChatCompletionMessageParam[] = sanitizeHistory(input.history).map((item) => ({
    role: item.role,
    content: item.text,
  }))

  try {
    return await runToolLoop(input, apiKey, prompt, historyMessages, language)
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    const toolsUnsupported = /tool|function|No endpoints found|does not support/i.test(text)

    if (!toolsUnsupported) throw error

    console.warn('[widget/agent] tools unavailable, falling back to text mode:', text)

    if (isEscalationRequest(input.message)) {
      await input.onTransferToHuman(`Клиент просит менеджера: ${input.message.slice(0, 200)}`)
      return { type: 'human_escalation', reply: transferReplyText(language), reason: input.message.slice(0, 200) }
    }

    const fallbackMessages: ChatCompletionMessageParam[] = [
      { role: 'system', content: fallbackPromptFor(prompt) },
      ...historyMessages,
      { role: 'user', content: input.message },
    ]
    const completion = await callWithLadder(apiKey, fallbackMessages, {
      allowFreeFallback: input.allowFreeFallback,
      withTools: false,
    })
    return textOutcome(completion.choices[0]?.message?.content?.trim() || '')
  }
}

async function runToolLoop(
  input: AgentInput,
  apiKey: string,
  prompt: string,
  historyMessages: ChatCompletionMessageParam[],
  language: string,
): Promise<AgentOutcome> {
  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: prompt },
    ...historyMessages,
    { role: 'user', content: input.message },
  ]

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const completion = await callWithLadder(apiKey, messages, {
      allowFreeFallback: input.allowFreeFallback,
      withTools: true,
    })

    const message = completion.choices[0]?.message
    const toolCalls = (message?.tool_calls ?? []).filter(
      (call): call is ChatCompletionMessageToolCall & { type: 'function' } => call.type === 'function',
    )

    console.info('[widget/agent] model response', {
      round,
      model: completion.model,
      finish: completion.choices[0]?.finish_reason,
      contentChars: message?.content?.length ?? 0,
      toolCalls: toolCalls.map((call) => call.function.name),
      reasoningChars: (message as { reasoning?: string } | undefined)?.reasoning?.length ?? 0,
    })

    if (toolCalls.length === 0) {
      return textOutcome(message?.content?.trim() || '')
    }

    // В историю кладём ровно то, что вернула модель: иначе следующий вызов с
    // tool-результатом будет отвергнут провайдером.
    messages.push({
      role: 'assistant',
      content: message?.content ?? null,
      tool_calls: toolCalls.map((call) => ({
        id: call.id,
        type: 'function' as const,
        function: { name: call.function.name, arguments: call.function.arguments },
      })),
    })

    const call = toolCalls[0]
    const args = parseArguments(call.function.arguments)

    if (call.function.name === 'transfer_to_human') {
      const reason = stringField(args, 'reason', 300) || input.message.slice(0, 300)
      await input.onTransferToHuman(reason)
      return { type: 'human_escalation', reply: transferReplyText(language), reason }
    }

    if (call.function.name === 'book_appointment') {
      const parsed = appointmentFromArgs(args)

      if (!parsed.ok) {
        messages.push({ role: 'tool', tool_call_id: call.id, content: parsed.error })
        continue
      }

      const saved = await input.onBookAppointment(parsed.appointment)

      if (!saved.ok) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: `Не удалось сохранить заявку: ${saved.error ?? 'ошибка сервиса'}. Извинись и предложи клиенту повторить попытку или связаться по телефону.`,
        })
        continue
      }

      return {
        type: 'booking_card',
        reply: bookingReply(language, parsed.appointment),
        appointment: parsed.appointment,
      }
    }

    messages.push({
      role: 'tool',
      tool_call_id: call.id,
      content: `Неизвестный инструмент ${call.function.name}. Ответь клиенту текстом без вызова инструментов.`,
    })
  }

  return { type: 'reply', reply: 'Извините, не получилось обработать запрос. Попробуйте ещё раз.' }
}
