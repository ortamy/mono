import { createServiceClient } from '@/utils/supabase/client'
import { checkRelevance } from '@/lib/jev'
import { checkRateLimit } from '@/lib/rate-limit'
import { hasActiveSubscription, isAllowedOrigin } from '@/lib/widget-guard'
import { getPilotClient, isPilotOriginAllowed } from '@/lib/pilot-clients'
import {
  accountByApiKey,
  appendChatLogs,
  fallbackDialogId,
  usageFor,
} from '@/lib/accounts/server'
import { isSelfServeKey } from '@/lib/accounts/types'
import { recordWidgetEvent } from '@/lib/widget-metrics'
import { type SupabaseClient } from '@supabase/supabase-js'
import OpenAI from 'openai'

/**
 * Чат встраиваемого AI-виджета.
 *
 * Роут платный: каждый запрос уходит в платный LLM через OpenRouter и
 * списывает деньги владельца виджета. api_key лежит в HTML страницы клиента и
 * публичен по определению, поэтому без проверок любой, кто скопировал ключ,
 * мог бы жечь бюджет бесконечно. Отсюда защита в пять шагов: лимит частоты,
 * активная подписка, разрешённый домен-хост, ограничение длины сообщения и
 * фильтр релевантности Jev перед платным вызовом LLM (lib/jev.ts).
 *
 * См. также app/api/widget/config/route.ts: виджет живёт на чужих доменах,
 * POST с JSON вызывает preflight, поэтому нужны и заголовки, и OPTIONS.
 */
const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
}

/** Сообщение длиннее лимита — спам или попытка раздуть счёт за токены. */
const MAX_MESSAGE_LENGTH = 1000

/**
 * api_key становится ключом Map в лимитере, поэтому длину ограничиваем и его:
 * иначе перебор с километровыми «ключами» раздувает память процесса.
 */
const MAX_API_KEY_LENGTH = 200

/** Один api_key с одного IP — не больше 10 запросов в минуту. */
const CHAT_RATE_LIMIT = { windowMs: 60 * 1000, max: 10 }

/**
 * OpenRouter — агрегатор моделей с API, совместимым с OpenAI, поэтому
 * используется штатный SDK. Официальный api.openai.com в виджете не
 * задействован: ключ и модель берутся у OpenRouter.
 */
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'

/**
 * Модель виджета. deepseek/deepseek-chat есть в каталоге OpenRouter
 * (GET /api/v1/models) и подходит для коротких ответов консьержа.
 */
const OPENROUTER_MODEL = 'deepseek/deepseek-chat'

/**
 * Клиент-заглушка для сообщений, чей api_key не найден. Раньше сюда писали
 * client_id: null, но в схеме chat_logs.client_id не nullable (и, вероятно,
 * есть FK на clients.id), поэтому вставка молча падала и следы перебора
 * ключей терялись. Строка с этим id создаётся миграцией
 * supabase/migrations/002_system_client.sql.
 */
const SYSTEM_CLIENT_ID = '00000000-0000-0000-0000-000000000000'

/**
 * Ответ демо-виджета, когда платного ключа OpenRouter нет. Показывать это
 * посетителю клиники нельзя, поэтому демо-страницу показываем только после
 * настройки ключа; текст нужен, чтобы поломка была видна сразу и не выглядела
 * как «бот молчит».
 */
const demoStubReply = (name: string) =>
  `Демо-режим: ключ OpenRouter не настроен. База знаний ${name} загружена, форма записи работает — ответы появятся после добавления ключа.`

/**
 * Ответ на сообщение, которое Jev признал офтопом. Один и тот же в демо и в
 * боевом режиме. Оплата за такой запрос не списывается: до OpenRouter он не
 * доходит, поэтому ответ стоит ровно один вызов классификатора.
 */
const OFF_TOPIC_REPLY = 'Извините, я консультирую только по нашим услугам.'

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsJsonHeaders, ...extraHeaders },
  })
}

/**
 * IP за прокси: сначала X-Forwarded-For (первый адрес в цепочке), затем
 * X-Real-IP. Fallback 'unknown' — тогда лимит считается на сам api_key, что
 * лучше, чем не считать вовсе.
 */
function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
}

/**
 * Проверки домена и подписки живут в lib/widget-guard.ts: это чистая логика
 * без сети и базы, её проще покрыть тестом отдельно от роута.
 */

/** Пишет сообщение в chat_logs, не роняя запрос из-за сбоя логов. */
async function logMessage(
  supabase: SupabaseClient,
  clientId: string,
  role: 'user' | 'assistant',
  message: string,
): Promise<void> {
  const { error } = await supabase.from('chat_logs').insert({
    client_id: clientId,
    role,
    message,
  })

  if (error) console.error('[widget/chat] chat_logs insert failed:', error.message)
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  })
}

type BookingForm = { type: 'booking_form'; service: string }

/**
 * Достаёт форму записи из ответа модели.
 *
 * Модель не всегда отдаёт «чистый» JSON: иногда оборачивает его в markdown-забор
 * ```json ... ```, поэтому забор снимаем. Но если модель добавила JSON к обычному
 * ответу (например, к рассказу о цене), это НЕ запрос формы: виджет в таком
 * случае показал бы форму вместо ответа, и пациент не узнал бы цену. Поэтому
 * формой считаем только ответ, который начинается с `{`, — то есть JSON целиком.
 */
function parseBookingForm(reply: string): BookingForm | null {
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

/**
 * Убирает JSON формы из текстового ответа. Модель иногда приписывает
 * `{"type":"booking_form",...}` к обычному ответу; если это не форма, пациент
 * не должен видеть в чате сырой JSON.
 */
function stripBookingJson(reply: string): string {
  return reply
    .replace(/```(?:json)?/gi, '')
    .replace(/\{[^{}]*"type"\s*:\s*"booking_form"[^{}]*\}/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Системная инструкция консьержа. Одна для демо и для боевых клиентов, чтобы
 * демо не расходилось с тем, что получит платный клиент.
 *
 * Языковое правило обязательно для Тбилиси: пациент пишет по-грузински, а база
 * знаний в основном русская. Без явного правила модель отвечает на языке базы,
 * и грузиноязычный посетитель получает русский текст — для клиники это
 * выглядит как «бот не для наших пациентов».
 */
/**
 * Язык вопроса определяем по алфавиту, а не отдаём модели: в промпте лежат и
 * русская, и грузинская базы, и модель отвечала на языке базы, а не вопроса
 * (русский вопрос получал грузинский ответ). Явное «язык вопроса: русский»
 * ставит модель на место.
 */
function detectLanguage(text: string): 'грузинский' | 'русский' | 'английский' {
  if (/[\u10D0-\u10FF]/.test(text)) return 'грузинский'
  if (/[а-яё]/i.test(text)) return 'русский'
  return 'английский'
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

Информация о нас: ${knowledge}.${georgianBlock}

Отвечай на вопросы, используя ТОЛЬКО эту информацию. Цены называй в лари (GEL / ლარი) так, как они записаны в базе знаний.

Если пользователь явно просит записаться, забронировать или купить (а не просто спрашивает цену или часы), верни ТОЛЬКО JSON без текста вокруг: {"type": "booking_form", "service": "название услуги"}. Значение service — на языке пользователя. К обычному ответу JSON не добавляй: виджет покажет форму вместо текста, и пациент не получит ответа.`
}

/** Один вызов OpenRouter. Ошибку пробрасывает — решение принимает вызывающий. */
async function askOpenRouter(
  apiKey: string,
  name: string,
  knowledge: string,
  message: string,
  knowledgeKa?: string,
): Promise<string> {
  const openai = new OpenAI({ apiKey, baseURL: OPENROUTER_BASE_URL })

  /**
   * OpenRouter проверяет, хватает ли баланса на max_tokens, ещё до вызова
   * модели. Без явного лимита запрос оценивается по максимуму модели
   * (16000) и на аккаунте с небольшим балансом падает с 402. Консьержу
   * хватает 400 токенов, и это же ограничивает счёт за один ответ.
   */
  /**
   * В промпт уходит только база знаний языка вопроса. Раньше отправлялись обе
   * (русская и грузинская), и на тонком балансе это было решающим: OpenRouter
   * считает доступный запас после вычета промпта, поэтому лишние ~700 символов
   * отнимали ровно тот ответ, который ещё оплачен. Бонус — ответ приходит
   * быстрее и стоит дешевле.
   */
  const questionLanguage = detectLanguage(message)
  const languageKnowledge =
    questionLanguage === 'грузинский' && knowledgeKa ? knowledgeKa : knowledge
  const systemContent = systemPromptFor(name, languageKnowledge, undefined, questionLanguage)

  const request = (maxTokens: number) =>
    openai.chat.completions.create({
      model: OPENROUTER_MODEL,
      messages: [
        { role: 'system', content: systemContent },
        { role: 'user', content: message },
      ],
      temperature: 0.7,
      max_tokens: maxTokens,
    })

  /**
   * Лестница лимитов вместо одного повтора: остаток на счёте OpenRouter тает
   * постепенно, и 402 приходит с разными «can only afford N». Спускаемся по
   * ступеням, пока сервис не согласится, — короткий ответ лучше 502 у
   * посетителя сайта клиники.
   */
  const ladder = [400, 160, 100, 60]
  let lastError: unknown

  for (let step = 0; step < ladder.length; step += 1) {
    try {
      const completion = await request(ladder[step])
      return completion.choices[0]?.message?.content?.trim() || 'Извините, я не могу ответить на этот вопрос.'
    } catch (error) {
      lastError = error
      const text = error instanceof Error ? error.message : String(error)
      // Не про баланс — повторять бессмысленно: сеть, ключ, лимит частоты.
      if (!/credits|max_tokens|402/i.test(text)) throw error
    }
  }

  throw lastError
}

/**
 * Ответ, когда на счёте OpenRouter кончились деньги (402 «can only afford N»).
 *
 * Показывать пациенту клиники «Не удалось получить ответ» нельзя: он решит, что
 * сломан сайт клиники. Поэтому честный текст с просьбой позвонить — и заявка
 * всё равно дойдёт, если человек нажмёт форму записи.
 */
const BUDGET_REPLIES = {
  ru: 'Прошу прощения, я временно не могу ответить. Позвоните нам — администратор подскажет цены и подберёт удобное время визита.',
  ka: 'ბოდიში, დროებით ვერ გიპასუხებთ. დაგვირეკეთ — ადმინისტრატორი გეტყვით ფასებს და შეარჩევს ვიზიტის მოსახერხებელ დროს.',
} as const

function budgetReplyFor(lang?: 'ru' | 'ka'): string {
  return lang === 'ka' ? BUDGET_REPLIES.ka : BUDGET_REPLIES.ru
}
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    // Битый JSON — ошибка клиента, а не 500 с деталями реализации.
    return jsonResponse({ error: 'Некорректный JSON' }, 400)
  }

  const { api_key, message, dialog_id } = (body ?? {}) as {
    api_key?: unknown
    message?: unknown
    dialog_id?: unknown
  }

  if (typeof api_key !== 'string' || !api_key || typeof message !== 'string' || !message.trim()) {
    return jsonResponse({ error: 'api_key and message are required' }, 400)
  }

  if (api_key.length > MAX_API_KEY_LENGTH) {
    return jsonResponse({ error: 'Некорректный api_key' }, 400)
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return jsonResponse(
      { error: `Сообщение слишком длинное: максимум ${MAX_MESSAGE_LENGTH} символов` },
      400,
    )
  }

  // Лимит считается до похода в базу и к LLM: отказ должен быть дешёвым.
  const ip = ipOf(request)
  const limit = checkRateLimit(`${api_key}:${ip}`, CHAT_RATE_LIMIT)
  if (limit.limited) {
    console.warn('[widget/chat] rate limit exceeded', { ip, retryAfter: limit.retryAfter })
    return jsonResponse(
      { error: 'Слишком много сообщений. Попробуйте через минуту.' },
      429,
      {
        'Retry-After': String(limit.retryAfter),
        'X-RateLimit-Limit': String(limit.limit),
        'X-RateLimit-Remaining': '0',
      },
    )
  }

  // Пилотные клиенты (lib/pilot-clients.ts): ни одного запроса в Supabase.
  // Клиент и база знаний берутся из репозитория, диалог пишется в console, а
  // форма записи уходит в Telegram через /api/widget/lead. Так демо и первые
  // платящие клиенты живут без проекта Supabase, который сейчас недоступен.
  const pilot = getPilotClient(api_key)
  if (pilot) {
    // Домен проверяем только у боевых пилотов: демо-ключ публичен по замыслу,
    // а локальные проверки идут с localhost.
    if (!isPilotOriginAllowed(pilot, request.headers.get('origin'), request.headers.get('referer'))) {
      console.warn('[widget/chat][pilot] domain mismatch', { client: pilot.name })
      return jsonResponse({ error: 'Домен не разрешён для этого API-ключа' }, 403)
    }

    // Пилоты ходят в тот же общий ключ OpenRouter, поэтому офтоп отсеивается и
    // здесь: иначе публичная демо-страница — бесплатный генератор текстов.
    if (!(await checkRelevance(message))) {
      console.info('[widget/chat][pilot] message filtered by Jev', { client: pilot.name })
      return jsonResponse({ reply: OFF_TOPIC_REPLY }, 200)
    }

    // Счётчик для ежедневной сводки. Считаем только сообщения, дошедшие до
    // модели: офтоп и отказы лимита — не диалог с клиникой.
    recordWidgetEvent(api_key, 'message')

    const pilotKey = process.env.OPENROUTER_API_KEY
    if (!pilotKey) {
      // Без ключа демо показывает понятную заглушку, а боевой клиент получает
      // честную ошибку: показывать пациенту клиники текст про «демо-режим» нельзя.
      if (pilot.demo) {
        console.warn('[widget/chat][pilot] OPENROUTER_API_KEY is not set — stub reply')
        return jsonResponse({ reply: demoStubReply(pilot.name), demo: true }, 200)
      }
      console.error('[widget/chat][pilot] OPENROUTER_API_KEY is not set')
      return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 503)
    }

    try {
      const reply = await askOpenRouter(
        pilotKey,
        pilot.name,
        pilot.knowledge,
        message,
        pilot.knowledge_ka,
      )
      // Диалог в лог: у пилотов нет chat_logs, но вопросы должно быть видно.
      console.info('[widget/chat][pilot]', {
        client: pilot.name,
        question: message.slice(0, 200),
        reply: reply.slice(0, 200),
      })

      // Модель попросила форму записи — отдаём структурой, как и в боевом режиме.
      const booking = parseBookingForm(reply)
      const cleanText = stripBookingJson(reply)
      if (booking) {
        return jsonResponse({ ...booking, reply: cleanText, demo: pilot.demo === true }, 200)
      }
      return jsonResponse({ reply: cleanText || reply.trim(), demo: pilot.demo === true }, 200)
    } catch (error) {
      console.error(
        '[widget/chat][pilot] LLM request failed:',
        error instanceof Error ? error.message : error,
      )
      // Пустой баланс — не повод показывать ошибку на сайте клиники.
      const text = error instanceof Error ? error.message : String(error)
      if (/402|credits|afford/i.test(text)) {
        console.warn('[widget/chat][pilot] OpenRouter budget exhausted, polite fallback', { client: pilot.name })
        return jsonResponse(
          { reply: budgetReplyFor(detectLanguage(message) === 'грузинский' ? 'ka' : 'ru'), demo: pilot.demo === true },
          200,
        )
      }
      return jsonResponse({ error: 'Не удалось получить ответ' }, 502)
    }
  }

  /**
   * Self-serve аккаунт (регистрация на сайте): ключ `sk_live_…`.
   *
   * Здесь же живёт бесплатный лимит: 200 диалогов считаются по уникальным
   * `dialog_id` в журнале аккаунта. Проверка стоит до OpenRouter — иначе
   * исчерпанный лимит продолжал бы тратить деньги на ответы, которые клиент
   * уже не оплатил.
   */
  if (isSelfServeKey(api_key)) {
    const account = accountByApiKey(api_key)

    if (!account) {
      return jsonResponse({ error: 'Client not found' }, 404)
    }

    if (!account.widgetEnabled) {
      return jsonResponse({ error: 'Виджет выключен в настройках' }, 403)
    }

    if (account.domain && !isAllowedOrigin(request.headers.get('origin'), request.headers.get('referer'), account.domain)) {
      console.warn('[widget/chat][account] domain mismatch', { clientId: account.id })
      return jsonResponse({ error: 'Домен не разрешён для этого API-ключа' }, 403)
    }

    const usage = usageFor(account)
    if (usage.exhausted) {
      // Виджет на сайте клиники: лимит закончился — консьерж вежливо замолкает.
      // Владелец видит «Подключите тариф» в кабинете, посетитель — просьбу
      // оставить телефон, чтобы запись не потерялась.
      console.info('[widget/chat][account] free limit exhausted', { clientId: account.id })
      return jsonResponse(
        {
          reply:
            'Извините, консьерж временно недоступен. Пожалуйста, оставьте телефон — мы перезвоним и ответим на вопрос.',
          limit_exhausted: true,
        },
        200,
      )
    }

    if (!(await checkRelevance(message))) {
      return jsonResponse({ reply: OFF_TOPIC_REPLY }, 200)
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY
    if (!openRouterKey) {
      console.error('[widget/chat][account] OPENROUTER_API_KEY is not set')
      return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 503)
    }

    let reply: string
    try {
      reply = await askOpenRouter(
        openRouterKey,
        account.clinicName || 'клиники',
        account.knowledge || '',
        message,
      )
    } catch (error) {
      console.error(
        '[widget/chat][account] LLM request failed:',
        error instanceof Error ? error.message : error,
      )
      return jsonResponse({ error: 'Не удалось получить ответ' }, 502)
    }

    const booking = parseBookingForm(reply)
    const cleanText = stripBookingJson(reply)
    const logText = cleanText || (booking ? `[форма записи: ${booking.service}]` : reply.trim())

    // Одна сессия посетителя = один диалог: id приходит из виджета, а если его
    // нет (старая сборка скрипта) — выводим стабильный из ключа и IP.
    const dialogId =
      typeof dialog_id === 'string' && dialog_id.trim()
        ? dialog_id.trim().slice(0, 120)
        : fallbackDialogId(api_key, ip)

    appendChatLogs(account.id, dialogId, [
      { role: 'user', message },
      { role: 'assistant', message: logText },
    ])

    if (booking) {
      return jsonResponse({ ...booking, reply: cleanText }, 200)
    }

    return jsonResponse({ reply: logText }, 200)
  }

  let supabase: SupabaseClient
  try {
    supabase = createServiceClient()
  } catch (error) {
    // Supabase не сконфигурирован (нет env или проект недоступен): 503 с CORS
    // понятнее виджету, чем uncaught-исключение и пустой 500.
    console.error(
      '[widget/chat] supabase client failed:',
      error instanceof Error ? error.message : error,
    )
    return jsonResponse({ error: 'Сервис временно недоступен' }, 503)
  }

  // Find client by api_key
  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('*')
    .eq('api_key', api_key)
    .single()

  if (clientError || !client) {
    // Ключ не найден — типичный признак перебора или устаревшего сниппета.
    // Пишем в лог под системным клиентом, чтобы это было видно в кабинете.
    console.warn('[widget/chat] unknown api_key', { ip, error: clientError?.message })
    await logMessage(supabase, SYSTEM_CLIENT_ID, 'user', message)
    return jsonResponse({ error: 'Client not found' }, 404)
  }

  if (!hasActiveSubscription(client)) {
    console.warn('[widget/chat] subscription inactive', { clientId: client.id, status: client.status })
    return jsonResponse({ error: 'Подписка не активна или истекла' }, 403)
  }

  // Домен проверяем после подписки, но до OpenRouter: неактивному клиенту
  // бессмысленно объяснять что-то про Origin.
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  if (!isAllowedOrigin(origin, referer, client.domain)) {
    console.warn('[widget/chat] domain mismatch', { clientId: client.id, origin, referer, domain: client.domain })
    return jsonResponse({ error: 'Домен не разрешён для этого API-ключа' }, 403)
  }

  // Фильтр Jev стоит после проверок ключа, подписки и домена: тратить даже
  // дешёвые вызовы классификатора на чужие запросы незачем. Но до чтения
  // базы знаний и OpenRouter — именно здесь экономится основной бюджет.
  // Ошибки внутри checkRelevance считаются «пропустить» (fail-open).
  const isRelevant = await checkRelevance(message)
  if (!isRelevant) {
    const reply = OFF_TOPIC_REPLY
    console.info('[widget/chat] message filtered by Jev', { clientId: client.id })

    // Пишем пару в chat_logs, чтобы диалог в кабинете не выглядел оборванным
    // и было видно, какие сообщения отсеял фильтр.
    await logMessage(supabase, client.id, 'user', message)
    await logMessage(supabase, client.id, 'assistant', reply)

    return jsonResponse({ reply }, 200)
  }

  // Fetch knowledge base for this client
  const { data: knowledgeBase, error: kbError } = await supabase
    .from('knowledge_base')
    .select('content')
    .eq('client_id', client.id)
    .maybeSingle()

  if (kbError) {
    console.error('[widget/chat] knowledge_base fetch failed:', kbError.message)
    return jsonResponse({ error: 'Failed to fetch knowledge base' }, 500)
  }

  const knowledgeBaseContent = knowledgeBase?.content || ''

  // OpenRouter: ключ общий на проект, поэтому демо и боевые клиенты идут через
  // один и тот же askOpenRouter — поведение демо не расходится с продуктом.
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    // Без ключа конструктор OpenAI бросил бы исключение до try/catch, и клиент
    // получил бы 500 без CORS-заголовков вместо понятного ответа.
    console.error('[widget/chat] OPENROUTER_API_KEY is not set')
    return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 500)
  }

  let reply: string
  try {
    reply = await askOpenRouter(apiKey, client.name, knowledgeBaseContent, message)
  } catch (error) {
    // Сеть, лимиты или отозванный ключ OpenRouter: пользователю — понятный отказ,
    // в лог — детали. Без catch виджет получал 500 без CORS-заголовков.
    console.error(
      '[widget/chat] LLM request failed:',
      error instanceof Error ? error.message : error,
    )
    return jsonResponse({ error: 'Не удалось получить ответ' }, 502)
  }

  // Модель попросила показать форму записи — отдаём структурой, а не текстом.
  // Поле reply оставляем для старых сборок виджета, которые ждут текст.
  const booking = parseBookingForm(reply)
  const cleanText = stripBookingJson(reply)
  // В журнале диалога форма должна быть видна человеку, а не сырым JSON.
  const logText = cleanText || (booking ? `[форма записи: ${booking.service}]` : reply.trim())

  await logMessage(supabase, client.id, 'user', message)
  await logMessage(supabase, client.id, 'assistant', logText)

  if (booking) {
    return jsonResponse({ ...booking, reply: cleanText }, 200)
  }

  return jsonResponse({ reply: logText }, 200)
}
