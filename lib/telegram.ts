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

export type TelegramResult = { ok: boolean; error?: string }

/**
 * Отправить текст в чат. chatIdOverride — чат клиники из lib/pilot-clients.ts;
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
    if (!response.ok) return { ok: false, error: `Telegram ${response.status}` }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'сетевая ошибка' }
  }
}
