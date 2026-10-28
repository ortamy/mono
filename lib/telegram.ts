/**
 * Отправка сообщений в Telegram Bot API.
 *
 * Вынесено из /api/widget/lead, потому что тем же каналом пользуется ежедневная
 * сводка виджета: два независимых копипаста разошлись бы при первой же правке
 * формата ошибок.
 */

/** Escape для parse_mode: HTML. Иначе «<» в имени клиента ломает разметку. */
export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export type TelegramResult = {
  ok: boolean
  error?: string
  /** ID отправленного сообщения: по reply на него менеджер привязывает ответ. */
  messageId?: number
  /** Чат, куда ушло сообщение: защита от ответа из чужого чата. */
  chatId?: string
}

/**
 * Отправить текст в чат. chatIdOverride — чат компании из lib/pilot-clients.ts;
 * если не задан, используется TELEGRAM_CHAT_ID (наш общий чат).
 */
export async function sendTelegram(text: string, chatIdOverride?: string): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = chatIdOverride || process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID не заданы' }
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    })
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean
      description?: string
      result?: { message_id?: unknown; chat?: { id?: unknown } }
    } | null

    if (!response.ok || !data || data.ok !== true) {
      return { ok: false, error: `Telegram ${response.status}` }
    }

    const messageId =
      typeof data.result?.message_id === 'number' && Number.isFinite(data.result.message_id)
        ? data.result.message_id
        : undefined
    const sentChatId =
      data.result?.chat?.id !== undefined && data.result?.chat?.id !== null
        ? String(data.result.chat.id)
        : undefined

    return { ok: true, messageId, chatId: sentChatId }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'сетевая ошибка' }
  }
}
