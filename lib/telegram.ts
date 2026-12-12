/**
 * Отправка сообщений в Telegram Bot API.
 *
 * Два бота:
 *   • admin  — TELEGRAM_BOT_TOKEN, уведомления студии (@monoaios);
 *   • client — TELEGRAM_CLIENT_BOT_TOKEN, заявки и кабинет клиента
 *              (@mono_client_bot).
 *
 * Клиентский отправитель никогда не подставляет TELEGRAM_CHAT_ID студии: если
 * чат клиента не задан, это ошибка, а не «отправим в общий чат». Иначе заявка
 * платного клиента снова оказалась бы у нас.
 */

import { escapeHtml } from '@/lib/escape';

/**
 * Escape для parse_mode: HTML. Иначе «<» в имени клиента ломает разметку.
 *
 * Живёт в `lib/escape.ts`: тот же хелпер используют письма (#096). Здесь —
 * реэкспорт, чтобы существующие вызовы `from '@/lib/telegram'` не менялись.
 */
export { escapeHtml };

export type TelegramBot = 'admin' | 'client'

export interface TelegramSendOptions {
  /** Какой бот отправляет. По умолчанию admin — старые вызовы не меняются. */
  bot?: TelegramBot
  /** Telegram reply_markup: inline-кнопки, web_app и т. п. */
  replyMarkup?: Record<string, unknown>
  /**
   * Показывать ли предпросмотр ссылок.
   *
   * По умолчанию **выключен**: операционные сообщения (алерт, заявка, ответ
   * менеджера) должны оставаться компактным текстом с быстрым переходом, а не
   * раздутой карточкой сайта. Включать точечно — только там, где превью полезно
   * (например, счёт на оплату).
   */
  linkPreview?: boolean
}

export type TelegramResult = {
  ok: boolean
  error?: string
  /** ID отправленного сообщения: по reply на него менеджер привязывает ответ. */
  messageId?: number
  /** Чат, куда ушло сообщение: защита от ответа из чужого чата. */
  chatId?: string
}

function tokenFor(bot: TelegramBot): string | undefined {
  if (bot === 'client') {
    // Fallback на админского бота — только вне продакшена: в локальных тестах
    // второго токена может не быть. В проде подмена бота означала бы, что
    // клиент получает заявки от админского @monoaios.
    return (
      process.env.TELEGRAM_CLIENT_BOT_TOKEN ||
      (process.env.NODE_ENV === 'production' ? undefined : process.env.TELEGRAM_BOT_TOKEN)
    )
  }
  return process.env.TELEGRAM_BOT_TOKEN
}

function defaultChatFor(bot: TelegramBot): string | undefined {
  // У клиентского бота нет «чата по умолчанию»: chat_id приходит из аккаунта.
  return bot === 'admin' ? process.env.TELEGRAM_CHAT_ID : undefined
}

/**
 * Отправить текст в чат.
 *
 * chatIdOverride — чат клиента/пилота; если не задан у админского бота,
 * используется TELEGRAM_CHAT_ID. Для клиентского бота override обязателен.
 */
export async function sendTelegram(
  text: string,
  chatIdOverride?: string,
  options: TelegramSendOptions = {},
): Promise<TelegramResult> {
  const bot = options.bot ?? 'admin'
  const token = tokenFor(bot)
  const chatId = chatIdOverride || defaultChatFor(bot)

  if (!token || !chatId) {
    return {
      ok: false,
      error:
        bot === 'client'
          ? 'TELEGRAM_CLIENT_BOT_TOKEN / chatId клиента не заданы'
          : 'TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID не заданы',
    }
  }

  try {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    }
    if (options.replyMarkup) body.reply_markup = options.replyMarkup

    /**
     * Превью ссылок. `link_preview_options` — актуальное поле Bot API,
     * `disable_web_page_preview` — устаревший флаг; отправляем оба, чтобы
     * поведение не зависело от версии клиента, который получил сообщение.
     *
     * Без этого каждая ссылка в алерте превращалась в карточку сайта: чат
     * занимал экран, а находка («402, нет баланса») уезжала за пределы видимой
     * области.
     */
    if (options.linkPreview !== true) {
      body.link_preview_options = { is_disabled: true }
      body.disable_web_page_preview = true
    }

    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // Без таймаута зависший Telegram держал бы cron до лимита функции
      // (60 с), а сообщение так и не ушло бы. 10 секунд — заведомо меньше.
      signal: AbortSignal.timeout(10_000),
    })
    const data = (await response.json().catch(() => null)) as {
      ok?: boolean
      description?: string
      result?: { message_id?: unknown; chat?: { id?: unknown } }
    } | null

    if (!response.ok || !data || data.ok !== true) {
      /**
       * `description` — единственный источник причины («chat not found»,
       * «bot was blocked»). Раньше он терялся, и алерт о простое опять
       * выглядел как «Telegram 400».
       */
      const reason = typeof data?.description === 'string' ? `: ${data.description.slice(0, 200)}` : ''
      return { ok: false, error: `Telegram ${response.status}${reason}` }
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

/** Клиентский бот: заявки и уведомления клиента. chatId обязателен. */
export async function sendClientTelegram(
  text: string,
  chatId: string,
  options: Omit<TelegramSendOptions, 'bot'> = {},
): Promise<TelegramResult> {
  return sendTelegram(text, chatId, { ...options, bot: 'client' })
}
