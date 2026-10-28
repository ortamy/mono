import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * Состояние живого диалога «клиент ↔ менеджер» для Human-in-the-Loop.
 *
 * Зачем файл, а не память процесса: менеджер отвечает в Telegram, а ответ
 * забирает отдельный процесс — скрипт scripts/telegram-manager.mjs (опрос
 * getUpdates). Оба процесса должны видеть одну и ту же сессию. JSON-файл в
 * tmp-chat/ переживает перезапуск dev-сервера и не попадает в git (tmp-*).
 *
 * Ограничения те же, что у остальных файловых сторов проекта (lib/accounts):
 * одна инстанция, запись не атомарна между процессами. Для демо и пилота этого
 * достаточно; на реальной нагрузке сессии переезжают в БД/Redis.
 */

const STORE_DIR = process.env.MONO_CHAT_DIR || join(process.cwd(), 'tmp-chat')
const STORE_PATH = join(STORE_DIR, 'active-session.json')
const NOTIFICATION_LOG = join(STORE_DIR, 'notifications.jsonl')

export type ChatStatus = 'active' | 'waiting_manager'

export type ManagerMessage = {
  id: string
  text: string
  at: string
  /** Имя менеджера из Telegram, если известно. */
  from?: string
}

export type ChatSession = {
  sessionId: string
  apiKey: string
  clientName?: string
  status: ChatStatus
  reason?: string
  lastUserMessage?: string
  createdAt: string
  updatedAt: string
  messages: ManagerMessage[]
  /**
   * ID уведомлений в Telegram, отправленных по этой сессии. Менеджер отвечает
   * реплаем на любое из них — ответ обязан уйти именно в эту сессию, а не в
   * «последнюю ждущую» (M-8).
   */
  telegramMessageIds?: number[]
  /** Чат, в который уходили уведомления: ответ из другого чата не принимаем. */
  telegramChatId?: string
}

type StoreShape = {
  activeSessionId?: string
  sessions: Record<string, ChatSession>
}

const MAX_SESSIONS = 50
const MAX_MESSAGES = 100
const MAX_TELEGRAM_MESSAGES = 20

const EMPTY_STORE: StoreShape = { sessions: {} }

function readStore(): StoreShape {
  if (!existsSync(STORE_PATH)) return { ...EMPTY_STORE, sessions: {} }

  try {
    const parsed = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as Partial<StoreShape>
    const sessions: Record<string, ChatSession> = {}

    if (parsed.sessions && typeof parsed.sessions === 'object') {
      for (const [key, value] of Object.entries(parsed.sessions)) {
        const session = value as Partial<ChatSession>
        if (!session || typeof session.sessionId !== 'string') continue
        sessions[key] = {
          sessionId: session.sessionId,
          apiKey: typeof session.apiKey === 'string' ? session.apiKey : '',
          clientName: typeof session.clientName === 'string' ? session.clientName : undefined,
          status: session.status === 'waiting_manager' ? 'waiting_manager' : 'active',
          reason: typeof session.reason === 'string' ? session.reason : undefined,
          lastUserMessage:
            typeof session.lastUserMessage === 'string' ? session.lastUserMessage : undefined,
          createdAt: typeof session.createdAt === 'string' ? session.createdAt : new Date().toISOString(),
          updatedAt: typeof session.updatedAt === 'string' ? session.updatedAt : new Date().toISOString(),
          messages: Array.isArray(session.messages)
            ? session.messages
                .filter(
                  (message): message is ManagerMessage =>
                    Boolean(message) &&
                    typeof message.text === 'string' &&
                    typeof message.id === 'string' &&
                    typeof message.at === 'string',
                )
                .slice(-MAX_MESSAGES)
            : [],
          telegramMessageIds: Array.isArray(session.telegramMessageIds)
            ? session.telegramMessageIds
                .filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
                .slice(-MAX_TELEGRAM_MESSAGES)
            : [],
          telegramChatId:
            typeof session.telegramChatId === 'string' ? session.telegramChatId : undefined,
        }
      }
    }

    return {
      activeSessionId: typeof parsed.activeSessionId === 'string' ? parsed.activeSessionId : undefined,
      sessions,
    }
  } catch (error) {
    console.error(
      '[widget-sessions] store is not readable, starting empty:',
      error instanceof Error ? error.message : error,
    )
    return { ...EMPTY_STORE, sessions: {} }
  }
}

function writeStore(store: StoreShape): void {
  try {
    mkdirSync(dirname(STORE_PATH), { recursive: true })
    const tempPath = `${STORE_PATH}.tmp`
    writeFileSync(tempPath, `${JSON.stringify(store, null, 2)}\n`, 'utf8')
    renameSync(tempPath, STORE_PATH)
  } catch (error) {
    // Ответ менеджера важнее состояния: не роняем роут из-за диска.
    console.error(
      '[widget-sessions] store write failed:',
      error instanceof Error ? error.message : error,
    )
  }
}

/** Обрезка стора: старые сессии не должны расти вечно. */
function prune(store: StoreShape): void {
  const entries = Object.values(store.sessions).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  for (let index = MAX_SESSIONS; index < entries.length; index += 1) {
    delete store.sessions[entries[index].sessionId]
  }

  for (const session of Object.values(store.sessions)) {
    if (session.messages.length > MAX_MESSAGES) {
      session.messages = session.messages.slice(-MAX_MESSAGES)
    }
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function getSession(sessionId: string): ChatSession | null {
  if (!sessionId) return null
  return readStore().sessions[sessionId] ?? null
}

/** Сессия, которую должен обслуживать менеджер: явная активная или последняя ждущая. */
export function activeSession(): ChatSession | null {
  const store = readStore()
  const explicit = store.activeSessionId ? store.sessions[store.activeSessionId] : undefined
  if (explicit) return explicit

  const waiting = Object.values(store.sessions)
    .filter((session) => session.status === 'waiting_manager')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return waiting[0] ?? null
}

export function isWaitingForManager(sessionId: string): boolean {
  return getSession(sessionId)?.status === 'waiting_manager'
}

/** Короткий код сессии для ответа менеджера без реплая: `#a1b2c3`. */
export function sessionCode(sessionId: string): string {
  return createHash('sha256').update(sessionId).digest('hex').slice(0, 6)
}

/**
 * Запомнить ID уведомления Telegram. Реплай на него — единственный надёжный
 * способ понять, какую из нескольких ждущих сессий имеет в виду менеджер.
 */
export function attachTelegramMessage(sessionId: string, messageId: number, chatId?: string): void {
  if (!sessionId || !Number.isFinite(messageId)) return
  const store = readStore()
  const session = store.sessions[sessionId]
  if (!session) return

  const ids = Array.isArray(session.telegramMessageIds) ? session.telegramMessageIds : []
  if (!ids.includes(messageId)) ids.push(messageId)
  session.telegramMessageIds = ids.slice(-MAX_TELEGRAM_MESSAGES)
  if (chatId) session.telegramChatId = chatId
  writeStore(store)
}

/** Сессия по реплаю на уведомление; чат должен совпадать, если он записан. */
export function sessionByTelegramMessage(messageId: number, chatId?: string): ChatSession | null {
  if (!Number.isFinite(messageId)) return null
  const normalizedChat = chatId ? String(chatId) : ''
  const found = Object.values(readStore().sessions).find(
    (session) =>
      Array.isArray(session.telegramMessageIds) && session.telegramMessageIds.includes(messageId),
  )
  if (!found) return null
  if (normalizedChat && found.telegramChatId && found.telegramChatId !== normalizedChat) return null
  return found
}

/** Сессия по короткому коду `#a1b2c3` из текста ответа. */
export function sessionByCode(code: string): ChatSession | null {
  const normalized = code.trim().replace(/^#/, '').toLowerCase()
  if (!/^[a-f0-9]{6}$/.test(normalized)) return null
  return (
    Object.values(readStore().sessions).find(
      (session) => sessionCode(session.sessionId) === normalized,
    ) ?? null
  )
}

/**
 * Ровно одна ждущая сессия. Такой fallback допустим для старых уведомлений без
 * ID; если ждущих несколько — лучше отказать, чем ответить не тому клиенту.
 */
export function singleWaitingSession(): ChatSession | null {
  const waiting = listWaitingSessions()
  return waiting.length === 1 ? waiting[0] : null
}

/**
 * Очередь эскалаций для админки: все сессии, где ждут менеджера.
 *
 * Хранилище пока файловое (tmp-chat/active-session.json): это состояние живого
 * диалога, а не клиентская база. Для блока «Требует внимания» достаточно
 * прочитать его на сервере; при переезде на БД сигнатура останется той же.
 */
export function listWaitingSessions(): ChatSession[] {
  return Object.values(readStore().sessions)
    .filter((session) => session.status === 'waiting_manager')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export type WaitingInput = {
  sessionId: string
  apiKey: string
  clientName?: string
  reason: string
  lastUserMessage: string
}

/**
 * Перевод на менеджера: статус «Ожидает менеджера», причина и последняя реплика.
 * Если сессия уже существует, её история ответов менеджера сохраняется.
 */
export function markWaitingForManager(input: WaitingInput): ChatSession {
  const store = readStore()
  const now = new Date().toISOString()
  const existing = store.sessions[input.sessionId]

  const session: ChatSession = existing ?? {
    sessionId: input.sessionId,
    apiKey: input.apiKey,
    createdAt: now,
    updatedAt: now,
    status: 'waiting_manager',
    messages: [],
  }

  session.apiKey = input.apiKey || session.apiKey
  session.clientName = input.clientName ?? session.clientName
  session.status = 'waiting_manager'
  session.reason = input.reason.slice(0, 1000)
  session.lastUserMessage = input.lastUserMessage.slice(0, 1000)
  session.updatedAt = now

  store.sessions[input.sessionId] = session
  store.activeSessionId = input.sessionId
  prune(store)
  writeStore(store)

  return session
}

export function removeActiveSession(sessionId?: string): void {
  const store = readStore()
  if (!sessionId || store.activeSessionId === sessionId) delete store.activeSessionId
  writeStore(store)
}

/**
 * Закрыть обращение: сессия перестаёт ждать менеджера.
 *
 * До этой функции статус ставился только в `waiting_manager` и никогда не
 * возвращался в `active`. Очередь росла монотонно: `prune` вытеснял старые
 * сессии по лимиту 50, то есть через месяц админка показывала не «кто ждёт», а
 * «кто когда-то ждал», и живые обращения терялись среди закрытых.
 *
 * Ответы менеджера не стираем: история переписки остаётся в сессии, поэтому
 * повторное обращение того же посетителя поднимает её с контекстом.
 */
export function closeSession(sessionId: string): ChatSession | null {
  const store = readStore()
  const session = store.sessions[sessionId]
  if (!session) return null

  // Идемпотентно: повторное закрытие уже закрытой сессии — не ошибка.
  if (session.status !== 'waiting_manager') return session

  session.status = 'active'
  session.updatedAt = new Date().toISOString()

  if (store.activeSessionId === sessionId) delete store.activeSessionId

  writeStore(store)
  return session
}

/**
 * Ответ менеджера из Telegram. Без sessionId доставляем только если ждущая
 * сессия ровно одна: выбирать «последнюю ждущую» при нескольких — значит
 * отправить ответ не тому клиенту (M-8). Возвращает null, если адресат не
 * определён.
 */
export function appendManagerMessage(
  text: string,
  options: { sessionId?: string; from?: string } = {},
): { session: ChatSession; message: ManagerMessage } | null {
  const clean = text.trim().slice(0, 4000)
  if (!clean) return null

  const store = readStore()
  let target = options.sessionId ? store.sessions[options.sessionId] : undefined

  if (!target) {
    // Старые уведомления без message_id: доставить можно только если ждущая
    // сессия ровно одна. Иначе «последняя ждущая» — это лотерея.
    const waiting = Object.values(store.sessions).filter(
      (session) => session.status === 'waiting_manager',
    )
    if (waiting.length === 1) target = waiting[0]
  }

  if (!target || target.status !== 'waiting_manager') return null

  const message: ManagerMessage = {
    id: makeId('m'),
    text: clean,
    at: new Date().toISOString(),
    ...(options.from ? { from: options.from.slice(0, 80) } : {}),
  }

  target.messages.push(message)
  if (target.messages.length > MAX_MESSAGES) target.messages = target.messages.slice(-MAX_MESSAGES)
  target.status = 'waiting_manager'
  target.updatedAt = message.at

  store.sessions[target.sessionId] = target
  store.activeSessionId = target.sessionId
  writeStore(store)

  return { session: target, message }
}

/** Ответы менеджера для виджета: GET /api/widget/messages. */
export function managerMessages(sessionId: string): ManagerMessage[] {
  return getSession(sessionId)?.messages ?? []
}

/**
 * Журнал отправленных уведомлений. Telegram не показывает боту его собственные
 * сообщения, поэтому единственный проверяемый след — ответ Bot API, который
 * здесь и фиксируется. Файл в tmp-chat/, в git не попадает.
 */
export function logNotification(
  kind: 'booking' | 'human_escalation' | 'client_message',
  text: string,
  ok: boolean,
  error?: string,
): void {
  try {
    mkdirSync(STORE_DIR, { recursive: true })
    appendFileSync(
      NOTIFICATION_LOG,
      `${JSON.stringify({ at: new Date().toISOString(), kind, ok, error: error ?? null, text })}\n`,
      'utf8',
    )
  } catch {
    // Лог — для проверки, а не для работы чата.
  }
}
