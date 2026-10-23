import { createServiceClient } from '@/utils/supabase/client'
import { checkRateLimit } from '@/lib/rate-limit'
import { hasActiveSubscription, isAllowedOrigin } from '@/lib/widget-guard'
import { type SupabaseClient } from '@supabase/supabase-js'
import OpenAI from 'openai'

/**
 * Чат встраиваемого AI-виджета.
 *
 * Роут платный: каждый запрос уходит в платный LLM через OpenRouter и
 * списывает деньги владельца виджета. api_key лежит в HTML страницы клиента и
 * публичен по определению, поэтому без проверок любой, кто скопировал ключ,
 * мог бы жечь бюджет бесконечно. Отсюда защита в четыре шага: лимит частоты,
 * активная подписка, разрешённый домен-хост и ограничение длины сообщения.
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
 * ```json ... ``` или добавляет пояснение вокруг. Поэтому снимаем забор и
 * пробуем разобрать строку, а также фрагмент от первой `{` до последней `}`.
 * Любая ошибка → null, и ответ уходит клиенту обычным текстом.
 */
function parseBookingForm(reply: string): BookingForm | null {
  const cleaned = reply
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

  const candidates = [cleaned]
  const first = cleaned.indexOf('{')
  const last = cleaned.lastIndexOf('}')
  if (first !== -1 && last > first) candidates.push(cleaned.slice(first, last + 1))

  for (const candidate of candidates) {
    try {
      const data = JSON.parse(candidate)
      if (data && data.type === 'booking_form') {
        const service =
          typeof data.service === 'string' && data.service.trim()
            ? data.service.trim().slice(0, 120)
            : 'Консультация'
        return { type: 'booking_form', service }
      }
    } catch {
      // не JSON — пробуем следующий вариант
    }
  }

  return null
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    // Битый JSON — ошибка клиента, а не 500 с деталями реализации.
    return jsonResponse({ error: 'Некорректный JSON' }, 400)
  }

  const { api_key, message } = (body ?? {}) as { api_key?: unknown; message?: unknown }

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

  const supabase = createServiceClient()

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

  // Configure the LLM client: OpenAI-совместимый SDK, запросы идут в OpenRouter.
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    // Без ключа конструктор OpenAI бросил бы исключение до try/catch, и клиент
    // получил бы 500 без CORS-заголовков вместо понятного ответа.
    console.error('[widget/chat] OPENROUTER_API_KEY is not set')
    return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 500)
  }

  const openai = new OpenAI({ apiKey, baseURL: OPENROUTER_BASE_URL })

  // Create system prompt with client knowledge base.
  // Инструкция про JSON — часть контракта с public/widget.js: увидев ответ
  // {"type":"booking_form"}, клиент рисует форму записи вместо текста.
  const systemPrompt = `Ты консьерж компании ${client.name}.
Вот информация о нас: ${knowledgeBaseContent}.
Отвечай на вопросы, используя ТОЛЬКО эту информацию.

Если пользователь выражает желание записаться, забронировать или купить, верни JSON вида: {"type": "booking_form", "service": "название услуги"}. В остальных случаях отвечай обычным текстом.`

  let reply: string
  try {
    const completion = await openai.chat.completions.create({
      model: OPENROUTER_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: message },
      ],
      temperature: 0.7,
    })

    reply =
      completion.choices[0]?.message?.content?.trim() || 'Извините, я не могу ответить на этот вопрос.'
  } catch (error) {
    // Сеть, лимиты или отозванный ключ OpenRouter: пользователю — понятный отказ,
    // в лог — детали. Без catch виджет получал 500 без CORS-заголовков.
    console.error(
      '[widget/chat] LLM request failed:',
      error instanceof Error ? error.message : error,
    )
    return jsonResponse({ error: 'Не удалось получить ответ' }, 502)
  }

  await logMessage(supabase, client.id, 'user', message)
  await logMessage(supabase, client.id, 'assistant', reply)

  // Модель попросила показать форму записи — отдаём структурой, а не текстом.
  // Поле reply оставляем для старых сборок виджета, которые ждут текст.
  const booking = parseBookingForm(reply)
  if (booking) {
    return jsonResponse({ ...booking, reply: reply.trim() }, 200)
  }

  return jsonResponse({ reply }, 200)
}
