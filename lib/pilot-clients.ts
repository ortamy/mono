import demoClient from '@/content/demos/dental-house.json'

/**
 * Пилотные клиенты без базы данных.
 *
 * Зачем: Supabase-проект сейчас недоступен (ddqzvuirdjubquhhrgys не резолвится),
 * а первый платящий клиент нужен раньше, чем появится полноценный онбординг.
 * Пока клиентов единицы, клиент — это JSON-файл в репозитории: ключ, домен,
 * база знаний и свой Telegram-чат для заявок. Подключение нового клиента =
 * добавить файл + строку в PILOT_CLIENTS + деплой (15 минут, без миграций).
 *
 * Когда клиентов станет больше пяти или понадобится самообслуживание — этот
 * модуль заменяется на Supabase, а форма ответа остаётся той же, поэтому
 * /api/widget/* менять не придётся.
 */

export type PilotClient = {
  /** Публичный ключ из сниппета: <script src=".../widget.js" data-api-key="..."> */
  api_key: string
  name: string
  /** Домен сайта клиента. Пусто — домен не проверяем (демо, локальная проверка). */
  domain?: string
  /** Чат клиники для заявок. Пусто — используем TELEGRAM_CHAT_ID из env. */
  telegram_chat_id?: string
  /** Язык ответа бота: ru или ka. Если пуст — определяем по алфавиту вопроса. */
  lang?: 'ru' | 'ka'
  /** Быстрые кнопки, показываемые под приветствием. Пусто — без кнопок. */
  quick_replies?: string[]
  greeting: string
  knowledge: string
  knowledge_ka?: string
  /** Демо-ключ: публичен, показывается на /demo/*, лиды идут в наш Telegram. */
  demo?: boolean
}

/**
 * Демо Dental House. База знаний — общий файл с демо-страницей
 * (/demo/dental-house), чтобы тексты на сайте и ответы бота не расходились.
 */
const DENTAL_HOUSE: PilotClient = {
  api_key: 'sk_demo_dental',
  name: demoClient.name,
  lang: 'ka',
  quick_replies: ['ფასები', 'ჩაწერა', 'მისამართი'],
  greeting: demoClient.greeting,
  knowledge: demoClient.knowledge,
  knowledge_ka: demoClient.knowledge_ka,
  demo: true,
}

/**
 * Реестр пилотных клиентов. Новый клиент — новый файл в content/clients/
 * и одна строка здесь.
 */
export const PILOT_CLIENTS: PilotClient[] = [DENTAL_HOUSE]

const BY_KEY = new Map(PILOT_CLIENTS.map((client) => [client.api_key, client]))

/** Клиент по ключу из сниппета. null — ключ не наш, дальше решает Supabase. */
export function getPilotClient(apiKey: string): PilotClient | null {
  return BY_KEY.get(apiKey) ?? null
}

/**
 * Проверка домена для пилотных клиентов. Демо и клиенты без domain пропускают
 * проверку: виджет на демо-странице грузится с нашего же домена, а локальные
 * проверки идут с localhost.
 */
export function isPilotOriginAllowed(client: PilotClient, origin: string | null, referer: string | null): boolean {
  if (client.demo || !client.domain) return true

  const allowed = client.domain
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '')

  const hosts = [origin, referer]
    .filter((value): value is string => Boolean(value))
    .map((value) => {
      try {
        return new URL(value).hostname.toLowerCase().replace(/^www\./, '')
      } catch {
        return ''
      }
    })

  return hosts.some((host) => host === allowed || host.endsWith(`.${allowed}`))
}
