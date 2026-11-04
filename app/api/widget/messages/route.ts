import { createHash, timingSafeEqual } from 'node:crypto'
import { handleTelegramUpdate } from '@/app/api/widget/chat/route'
import { listAccountTelegramChats } from '@/lib/accounts/server'
import { getSession } from '@/lib/widget-sessions'
import { PILOT_CLIENTS } from '@/lib/pilot-clients'

/**
 * Сообщения живого менеджера для виджета.
 *
 *   GET  /api/widget/messages/?session_id=…&api_key=…
 *        -> { status, waiting, messages: [{ id, text, at, from? }] }
 *   POST /api/widget/messages/  (Telegram webhook)
 *        -> принимает update от Bot API и кладёт ответ менеджера в сессию.
 *
 * Виджет опрашивает GET раз в 3 секунды, пока сессия в статусе
 * «Ожидает менеджера». Отдельного WebSocket нет намеренно: тот же приём, что и
 * у остальных роутов виджета, — обычный fetch с CORS, без инфраструктуры.
 *
 * POST нужен для боевого режима (setWebhook). В демо ответ менеджера забирает
 * scripts/telegram-manager.mjs через getUpdates и пишет в тот же файл сессий.
 */

export const runtime = 'nodejs'

const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: corsJsonHeaders })
}

/**
 * Сравнение заголовка с секретом за постоянное время.
 *
 * `!==` для секрета — утечка по времени: побайтовое сравнение строк в V8
 * выходит раньше на первом несовпадении. Сначала хешируем обе стороны, чтобы
 * `timingSafeEqual` не требовал одинаковой длины (как в lib/admin/auth.ts).
 */
function secretMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false
  // Хеши выравнивают длину: timingSafeEqual в Node требует равные буферы, а
  // длина секрета не должна быть наблюдаемой.
  const leftHash = createHash('sha256').update(provided.normalize('NFKC'), 'utf8').digest()
  const rightHash = createHash('sha256').update(expected.normalize('NFKC'), 'utf8').digest()
  return timingSafeEqual(leftHash, rightHash)
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Telegram-Bot-Api-Secret-Token',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const sessionId = (url.searchParams.get('session_id') || '').trim().slice(0, 120)
  const apiKey = (url.searchParams.get('api_key') || '').trim().slice(0, 200)

  if (!sessionId) {
    return jsonResponse({ error: 'session_id is required' }, 400)
  }

  const session = getSession(sessionId)

  // Сессии нет (демо перезапустили, файл очистили) — для виджета это не ошибка:
  // он перестанет опрашивать и продолжит работать с ботом.
  if (!session) {
    return jsonResponse({ session_id: sessionId, status: 'closed', waiting: false, messages: [] }, 200)
  }

  /**
   * api_key обязателен и должен совпадать с ключом сессии.
   *
   * Раньше проверка срабатывала, только когда api_key передан: запрос без
   * параметра отдавал переписку с менеджером (имя клиента и все ответы) любому,
   * кто знает session_id. session_id не секрет — он приходит из браузера
   * посетителя и пишется в тексты уведомлений менеджеру.
   */
  if (!session.apiKey || session.apiKey !== apiKey) {
    return jsonResponse({ error: 'Сессия не найдена' }, 403)
  }

  return jsonResponse(
    {
      session_id: session.sessionId,
      status: session.status,
      waiting: session.status === 'waiting_manager',
      client_name: session.clientName ?? null,
      messages: session.messages,
    },
    200,
  )
}

/**
 * Чаты, от имени которых принимается ответ менеджера: общий TELEGRAM_CHAT_ID,
 * персональные чаты пилотов и Telegram-чаты клиентских аккаунтов (миграция 077).
 *
 * Без этого списка любой, кто добавил нашего бота в свой чат (или подделал
 * update), отвечал бы клиенту в виджете — сообщение уходило бы посетителю как
 * «ответ менеджера».
 *
 * Список аккаунтов читается из БД, поэтому функция асинхронная. Ошибка чтения
 * не должна отключать вебхук: env и пилоты остаются, а менеджер клиента
 * получит отказ только если его чата нет нигде.
 */
async function allowedManagerChats(): Promise<string[]> {
  const chats: string[] = []
  const main = (process.env.TELEGRAM_CHAT_ID || '').trim()
  if (main) chats.push(main)

  for (const pilot of PILOT_CLIENTS) {
    const chatId = (pilot.telegram_chat_id || '').trim()
    if (chatId && chats.indexOf(chatId) === -1) chats.push(chatId)
  }

  for (const chatId of await listAccountTelegramChats()) {
    if (chatId && chats.indexOf(chatId) === -1) chats.push(chatId)
  }

  return chats
}

/**
 * Telegram webhook.
 *
 * Секрет проверяется строго (fail-closed): если TELEGRAM_WEBHOOK_SECRET не
 * задан, POST отклоняется. Раньше проверка была «только если настроен», и на
 * проде без переменной любой мог отправить поддельный update — вписать текст от
 * имени менеджера в чужой диалог компании. Демо пользуется getUpdates
 * (scripts/telegram-manager.mjs), вебхук там не нужен, поэтому закрытый роут
 * ничего не ломает.
 */
/**
 * Уже обработанные update_id.
 *
 * Telegram повторяет апдейт, если вебхук ответил не-2xx или не уложился в
 * таймаут, — и без этой проверки менеджер получал два одинаковых ответа в
 * диалог (видно клиенту как «бот ответил дважды»). Множество в памяти процесса:
 * при нескольких инстансах дубль возможен, но там и сессии уже не файловые.
 * Ограничено, чтобы долгоживущий процесс не копил id бесконечно.
 */
const seenUpdateIds = new Set<number>()
const MAX_SEEN_UPDATES = 500

function isDuplicateUpdate(update: unknown): boolean {
  const id = (update as { update_id?: unknown } | null)?.update_id
  if (typeof id !== 'number' || !Number.isFinite(id)) return false
  if (seenUpdateIds.has(id)) return true

  seenUpdateIds.add(id)
  if (seenUpdateIds.size > MAX_SEEN_UPDATES) {
    const oldest = seenUpdateIds.values().next().value
    if (oldest !== undefined) seenUpdateIds.delete(oldest)
  }
  return false
}

export async function POST(request: Request) {
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim()

  if (!secret) {
    console.error(
      '[widget/messages] TELEGRAM_WEBHOOK_SECRET не задан — вебхук отклонён (fail-closed). ' +
        'Сгенерируйте секрет и передайте его в setWebhook (secret_token).',
    )
    return jsonResponse({ ok: false, error: 'webhook not configured' }, 503)
  }

  if (!secretMatches(request.headers.get('x-telegram-bot-api-secret-token'), secret)) {
    console.warn('[widget/messages] webhook secret mismatch')
    return jsonResponse({ ok: false, error: 'forbidden' }, 403)
  }

  let update: unknown
  try {
    update = await request.json()
  } catch {
    return jsonResponse({ ok: false, error: 'Некорректный JSON' }, 400)
  }

  // 200, а не 4xx: для Telegram это «доставлено», и он перестанет повторять.
  // Отдельный маркер в теле — чтобы отличать дубль от обычной обработки в логах.
  if (isDuplicateUpdate(update)) {
    console.info('[widget/messages] duplicate update ignored')
    return jsonResponse({ ok: true, duplicate: true }, 200)
  }

  // Второй барьер после секрета: update должен прийти из чата, который мы
  // считаем «своим». Ошибка в списке чатов не должна ронять вебхук — тогда
  // менеджер просто не сможет ответить, поэтому пишем предупреждение.
  const chats = await allowedManagerChats()
  if (chats.length > 0) {
    const chatId = chatIdOf(update)
    if (chatId && chats.indexOf(chatId) === -1) {
      console.warn('[widget/messages] update from unexpected chat ignored', { chat_id: chatId })
      return jsonResponse({ ok: true, ignored: 'foreign_chat' }, 200)
    }
  }

  const result = await handleTelegramUpdate(update)
  return jsonResponse(result, result.ok ? 200 : 422)
}

/** chat.id из update, строкой: Telegram присылает число, env — строку. */
function chatIdOf(update: unknown): string | null {
  const message = (update as { message?: { chat?: { id?: unknown } } } | null)?.message
  const id = message?.chat?.id
  if (typeof id === 'number' && Number.isFinite(id)) return String(id)
  if (typeof id === 'string' && id.trim()) return id.trim()
  return null
}
