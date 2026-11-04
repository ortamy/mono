import { createHash, timingSafeEqual } from 'node:crypto'

import { sendClientTelegram } from '@/lib/telegram'

/**
 * Webhook клиентского бота `@mono_client_bot`.
 *
 * Phase 0: бот отвечает на /start, /app, /leads, /help и даёт кнопку на
 * веб-кабинет. Привязка чата по коду и Telegram Mini App — Phase 1.
 *
 * Контур отдельный от админского бота:
 *   • свой токен `TELEGRAM_CLIENT_BOT_TOKEN`;
 *   • свой секрет `TELEGRAM_CLIENT_WEBHOOK_SECRET`;
 *   • админский вебхук сюда не ходит.
 *
 * Секрет fail-closed: без него роут отвечает 503, с чужим заголовком — 403.
 * Иначе кто угодно мог бы отправить фейковый update и от имени бота ответить
 * клиенту.
 */

export const runtime = 'nodejs'

const CABINET_URL = 'https://getmono.site/dashboard/'
const LEADS_URL = 'https://getmono.site/dashboard/?tab=leads'

type TelegramUpdate = {
  update_id?: number
  message?: {
    text?: string
    chat?: { id?: number | string }
    from?: { is_bot?: boolean }
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function secretMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false
  // Хеши выравнивают длину: timingSafeEqual требует одинаковые буферы, а длина
  // секрета не должна быть наблюдаемой по времени ответа.
  const left = createHash('sha256').update(provided.normalize('NFKC'), 'utf8').digest()
  const right = createHash('sha256').update(expected.normalize('NFKC'), 'utf8').digest()
  return timingSafeEqual(left, right)
}

const seenUpdateIds = new Set<number>()
const MAX_SEEN_UPDATES = 500

function isDuplicateUpdate(update: TelegramUpdate): boolean {
  const id = update.update_id
  if (typeof id !== 'number' || !Number.isFinite(id)) return false
  if (seenUpdateIds.has(id)) return true
  seenUpdateIds.add(id)
  if (seenUpdateIds.size > MAX_SEEN_UPDATES) {
    const oldest = seenUpdateIds.values().next().value
    if (oldest !== undefined) seenUpdateIds.delete(oldest)
  }
  return false
}

function chatIdOf(update: TelegramUpdate): string | null {
  const id = update.message?.chat?.id
  if (typeof id === 'number' && Number.isFinite(id)) return String(id)
  if (typeof id === 'string' && id.trim()) return id.trim()
  return null
}

function cabinetButton(): Record<string, unknown> {
  return {
    inline_keyboard: [[{ text: 'Открыть кабинет', url: CABINET_URL }]],
  }
}

function leadsButton(): Record<string, unknown> {
  return {
    inline_keyboard: [[{ text: 'Открыть заявки', url: LEADS_URL }]],
  }
}

interface Reply {
  text: string
  replyMarkup?: Record<string, unknown>
}

function replyFor(command: string): Reply {
  if (command === '/start') {
    return {
      text:
        'Здравствуйте! Это бот кабинета mono.\n\n' +
        'Здесь приходят заявки с вашего сайта. Кабинет — заявки, диалоги, база знаний и настройки консьержа.\n\n' +
        'Команды: /app — кабинет, /leads — заявки, /help — помощь.',
      replyMarkup: cabinetButton(),
    }
  }

  if (command === '/app') {
    return {
      text: 'Кабинет клиента mono.: заявки, диалоги и настройки.',
      replyMarkup: cabinetButton(),
    }
  }

  if (command === '/leads') {
    return {
      text: 'Заявки вашего AI-консьержа. Если чего-то не хватает — напишите в поддержку.',
      replyMarkup: leadsButton(),
    }
  }

  if (command === '/bind') {
    return {
      text:
        'Привязка чата появится в следующем обновлении. Пока откройте кабинет и отправьте заявку оттуда.',
      replyMarkup: cabinetButton(),
    }
  }

  if (command === '/help') {
    return {
      text:
        'Команды бота:\n' +
        '/start — открыть кабинет\n' +
        '/app — кабинет\n' +
        '/leads — заявки\n' +
        '/help — помощь\n\n' +
        'Заявки приходят автоматически; отвечать на них можно в кабинете.',
    }
  }

  return {
    text: 'Не понял команду. /start — кабинет, /help — список команд.',
    replyMarkup: cabinetButton(),
  }
}

export async function POST(request: Request): Promise<Response> {
  const secret = (process.env.TELEGRAM_CLIENT_WEBHOOK_SECRET || '').trim()
  if (!secret) {
    console.error(
      '[telegram/client] TELEGRAM_CLIENT_WEBHOOK_SECRET не задан — вебхук отклонён (fail-closed).',
    )
    return json({ ok: false, error: 'webhook not configured' }, 503)
  }

  if (!secretMatches(request.headers.get('x-telegram-bot-api-secret-token'), secret)) {
    console.warn('[telegram/client] webhook secret mismatch')
    return json({ ok: false, error: 'forbidden' }, 403)
  }

  let update: TelegramUpdate
  try {
    update = (await request.json()) as TelegramUpdate
  } catch {
    return json({ ok: false, error: 'invalid json' }, 400)
  }

  // 200 на дубль: Telegram перестанет повторять апдейт.
  if (isDuplicateUpdate(update)) {
    return json({ ok: true, duplicate: true }, 200)
  }

  const message = update.message
  if (!message || message.from?.is_bot) return json({ ok: true }, 200)

  const text = typeof message.text === 'string' ? message.text.trim() : ''
  if (!text || !text.startsWith('/')) return json({ ok: true }, 200)

  const chatId = chatIdOf(update)
  if (!chatId) return json({ ok: true, ignored: 'no_chat' }, 200)

  // Команда может прийти как `/start@mono_client_bot` — сравниваем без username.
  const command = text.split(/\s+/)[0].split('@')[0].toLowerCase()
  const reply = replyFor(command)

  const sent = await sendClientTelegram(reply.text, chatId, {
    ...(reply.replyMarkup ? { replyMarkup: reply.replyMarkup } : {}),
  })

  if (!sent.ok) {
    // Не 5xx: Telegram будет ретраить бесконечно, а причина чаще в env/токене.
    console.warn('[telegram/client] reply failed:', sent.error)
  }

  return json({ ok: true }, 200)
}

export async function GET(): Promise<Response> {
  // Вебхук принимает только POST. Явный 405 лучше, чем пустой 200: иначе
  // мониторинг решает, что endpoint жив, хотя Telegram сюда не ходит.
  return json({ ok: false, error: 'method not allowed' }, 405)
}
