import { handleTelegramUpdate } from '@/app/api/widget/chat/route'
import { getSession } from '@/lib/widget-sessions'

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

  // api_key не даёт чужому session_id вытащить переписку с менеджером.
  if (apiKey && session.apiKey && session.apiKey !== apiKey) {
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
 * Telegram webhook. Секрет проверяем, только если он настроен: в демо бот
 * работает через getUpdates, и вебхук может быть не выставлен вовсе.
 */
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
    return jsonResponse({ ok: false, error: 'forbidden' }, 403)
  }

  let update: unknown
  try {
    update = await request.json()
  } catch {
    return jsonResponse({ ok: false, error: 'Некорректный JSON' }, 400)
  }

  const result = await handleTelegramUpdate(update)
  return jsonResponse(result, result.ok ? 200 : 422)
}
