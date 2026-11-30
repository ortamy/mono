import demoClient from '@/content/demos/dental-house.json'
import hotelDemoClient from '@/content/demos/hotel.json'
import restaurantDemoClient from '@/content/demos/restaurant.json'
import beautyDemoClient from '@/content/demos/beauty.json'
import autoDemoClient from '@/content/demos/auto.json'
import wineryDemoClient from '@/content/demos/winery.json'
import kitchenShopClient from '@/content/clients/kitchen-shop.json'
import hotelSupportClient from '@/content/clients/hotel-support.json'
import monoMainClient from '@/content/clients/mono-main.json'
import monoMainEnClient from '@/content/clients/mono-main-en.json'
import type { WidgetLang, WidgetLeadButton, WidgetManager, WidgetMode, WidgetTheme } from './widget-config'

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
  /**
   * Дополнительные разрешённые хосты: staging-домен, localhost и 127.0.0.1 для
   * локальных проверок. Основной домен остаётся в `domain`, чтобы старые
   * клиенты и документация не меняли форму записи.
   */
  domains?: string[]
  /** Чат компании для заявок. Пусто — используем TELEGRAM_CHAT_ID из env. */
  telegram_chat_id?: string
  /** Язык интерфейса виджета: ru, ka или en. Если пуст — русский. */
  lang?: WidgetLang
  /** Сценарий заявки: запись (booking), заявка (lead), номер (hotel) или столик (restaurant). */
  mode?: WidgetMode
  /** Кнопка «Оставить заявку» в окне виджета. Пусто — кнопки нет. */
  leadButton?: WidgetLeadButton
  /** Быстрые кнопки, показываемые под приветствием. Пусто — без кнопок. */
  quickReplies?: string[]
  /**
   * @deprecated Старое snake_case-имя быстрых кнопок. Оставлено, чтобы клиенты,
   * заведённые до white-label, не потеряли кнопки. Новые конфиги пишут
   * `quickReplies`; при чтении используется оно.
   */
  quick_replies?: string[]
  /** Первое сообщение в чате. Заменяет `greeting`, если задано. */
  welcomeMessage?: string
  /** Логотип компании для шапки виджета. Относительный путь достраивается от API. */
  avatarUrl?: string
  /** Цвета виджета: primaryColor, bgColor, textColor. */
  theme?: WidgetTheme
  /** Кто подключается после передачи менеджеру. Пусто — нейтральный «Администратор». */
  manager?: WidgetManager
  /** Аварийный выключатель UI-блоков для этого клиента. */
  uiV2?: boolean
  /**
   * WebMCP: инструменты для агентов браузера на сайте клиента.
   *
   * Включается per-client, а не глобально: скрипт виджета живёт на чужом домене
   * и регистрирует инструменты от имени клиники. Пока спецификация в origin
   * trial, включаем точечно — на демо Dental House, где идёт показ.
   * Дескриптор инструмента отдаёт `/api/widget/config`, подготовку — только
   * `/api/widget/prepare` и только для клиентов с этим флагом.
   */
  webmcp?: boolean
  greeting: string
  knowledge: string
  knowledge_ka?: string
  /** Демо-ключ: публичен, показывается на /demo/*, лиды идут в наш Telegram. */
  demo?: boolean
}

/**
 * Чат основателя для заявок демо-клиентов.
 *
 * У демо нет администратора, которому можно передать заявку: Dental House
 * существует только как витрина /demo/dental-house. Поэтому уведомление (и
 * просьба позвать человека) уходит в личный чат основателя — на живом показе
 * по нему можно перезвонить, пока посетитель ещё на странице.
 *
 * Отдельный адрес, а не общий `TELEGRAM_CHAT_ID`: на Render он задан в дашборде
 * и может быть групповым чатом студии, а заявка демо должна попадать именно
 * основателю. `TELEGRAM_FOUNDER_CHAT_ID` переопределяет адрес для проверок и
 * смены чата без правки кода; литерал — запасной, чтобы демо работало сразу
 * после деплоя.
 */
const DEMO_FOUNDER_CHAT_ID = (process.env.TELEGRAM_FOUNDER_CHAT_ID || '').trim() || '8490795583'

/**
 * Демо Dental House. База знаний — общий файл с демо-страницей
 * (/demo/dental-house), чтобы тексты на сайте и ответы бота не расходились.
 */
const DENTAL_HOUSE: PilotClient = {
  api_key: 'sk_demo_dental',
  name: demoClient.name,
  lang: 'ka',
  telegram_chat_id: DEMO_FOUNDER_CHAT_ID,
  quickReplies: demoClient.quickReplies,
  welcomeMessage: demoClient.welcomeMessage,
  avatarUrl: demoClient.avatarUrl,
  theme: demoClient.theme,
  manager: demoClient.manager,
  greeting: demoClient.greeting,
  knowledge: demoClient.knowledge,
  knowledge_ka: demoClient.knowledge_ka,
  demo: true,
  // Пилот WebMCP: на демо-странице агент браузера может открыть панель записи
  // с предзаполненными полями. Бронь при этом создаёт человек кликом — см.
  // lib/webmcp/booking-tool.ts.
  webmcp: true,
}

/**
 * Демо Kitchen Shop. База знаний — общий файл с демо-страницей
 * (/demo/kitchen-shop), чтобы тексты на сайте и ответы бота не расходились.
 */
const KITCHEN_SHOP: PilotClient = {
  api_key: kitchenShopClient.api_key,
  name: kitchenShopClient.name,
  lang: 'ru',
  quickReplies: kitchenShopClient.quickReplies,
  welcomeMessage: kitchenShopClient.welcomeMessage,
  avatarUrl: kitchenShopClient.avatarUrl,
  theme: kitchenShopClient.theme,
  greeting: kitchenShopClient.greeting,
  knowledge: kitchenShopClient.knowledge,
  demo: true,
}

/**
 * Демо Hotel Support (отель / сервис для гостей). База знаний — общий файл с
 * демо-страницей (/demo/hotel-support), чтобы тексты на сайте и ответы бота
 * не расходились.
 */
const HOTEL_SUPPORT: PilotClient = {
  api_key: hotelSupportClient.api_key,
  name: hotelSupportClient.name,
  lang: 'ru',
  quickReplies: hotelSupportClient.quickReplies,
  welcomeMessage: hotelSupportClient.welcomeMessage,
  avatarUrl: hotelSupportClient.avatarUrl,
  theme: hotelSupportClient.theme,
  greeting: hotelSupportClient.greeting,
  knowledge: hotelSupportClient.knowledge,
  demo: true,
}

/**
 * Демо бутик-отеля (/demo/hotel). База знаний — тот же JSON, из которого
 * собрана страница: цены и условия на лендинге и в ответах бота совпадают.
 *
 * `mode: 'hotel'` включает инструмент book_room и подписи карточки брони
 * номера; сценарий записи у отеля спрашивал бы «какая услуга».
 */
const HOTEL_DEMO: PilotClient = {
  api_key: hotelDemoClient.api_key,
  name: hotelDemoClient.brand,
  lang: 'ru',
  mode: 'hotel',
  quickReplies: hotelDemoClient.quickReplies,
  welcomeMessage: hotelDemoClient.welcomeMessage,
  avatarUrl: hotelDemoClient.avatarUrl,
  theme: hotelDemoClient.theme,
  greeting: hotelDemoClient.greeting,
  knowledge: hotelDemoClient.knowledge,
  demo: true,
}

/**
 * Демо ресторана (/demo/restaurant). `mode: 'restaurant'` включает book_table:
 * гостю нужны дата, время, число гостей, имя и телефон, а не «услуга и дата».
 */
const RESTAURANT_DEMO: PilotClient = {
  api_key: restaurantDemoClient.api_key,
  name: restaurantDemoClient.brand,
  lang: 'ru',
  mode: 'restaurant',
  quickReplies: restaurantDemoClient.quickReplies,
  welcomeMessage: restaurantDemoClient.welcomeMessage,
  avatarUrl: restaurantDemoClient.avatarUrl,
  theme: restaurantDemoClient.theme,
  greeting: restaurantDemoClient.greeting,
  knowledge: restaurantDemoClient.knowledge,
  demo: true,
}

/**
 * Демо салона красоты (/demo/beauty). `mode: 'beauty'` включает book_slot:
 * услуга, дата, время, имя и телефон; мастер — необязательное уточнение.
 */
const BEAUTY_DEMO: PilotClient = {
  api_key: beautyDemoClient.api_key,
  name: beautyDemoClient.brand,
  lang: 'ru',
  mode: 'beauty',
  quickReplies: beautyDemoClient.quickReplies,
  welcomeMessage: beautyDemoClient.welcomeMessage,
  avatarUrl: beautyDemoClient.avatarUrl,
  theme: beautyDemoClient.theme,
  greeting: beautyDemoClient.greeting,
  knowledge: beautyDemoClient.knowledge,
  demo: true,
}

/**
 * Демо автосервиса (/demo/auto). `mode: 'auto'` включает request_quote и
 * book_slot: сначала заявка на расчёт, потом запись на конкретное время.
 */
const AUTO_DEMO: PilotClient = {
  api_key: autoDemoClient.api_key,
  name: autoDemoClient.brand,
  lang: 'ru',
  mode: 'auto',
  quickReplies: autoDemoClient.quickReplies,
  welcomeMessage: autoDemoClient.welcomeMessage,
  avatarUrl: autoDemoClient.avatarUrl,
  theme: autoDemoClient.theme,
  greeting: autoDemoClient.greeting,
  knowledge: autoDemoClient.knowledge,
  demo: true,
}

/**
 * Демо винодельни (/demo/winery). `mode: 'winery'` включает book_slot с
 * числом гостей: программа, дата, время, гости, имя и телефон.
 */
const WINERY_DEMO: PilotClient = {
  api_key: wineryDemoClient.api_key,
  name: wineryDemoClient.brand,
  lang: 'ru',
  mode: 'winery',
  quickReplies: wineryDemoClient.quickReplies,
  welcomeMessage: wineryDemoClient.welcomeMessage,
  avatarUrl: wineryDemoClient.avatarUrl,
  theme: wineryDemoClient.theme,
  greeting: wineryDemoClient.greeting,
  knowledge: wineryDemoClient.knowledge,
  demo: true,
}

/**
 * Хосты самого сайта из env: `NEXT_PUBLIC_SITE_URL` — где лежит сборка,
 * `NEXT_PUBLIC_CANONICAL_URL` — индексный домен. Собственный виджет не должен
 * ломаться после смены домена: allowlist дополняется автоматически, а не
 * зависит от строки в JSON, забытой при переезде (P0-01 из аудита).
 */
function siteHostsFromEnv(): string[] {
  const hosts = [process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_CANONICAL_URL]
    .map((value) => {
      if (!value) return ''
      try {
        return new URL(value).hostname
      } catch {
        return ''
      }
    })
    .filter((host) => host.length > 0)

  return Array.from(new Set(hosts))
}

const SITE_HOSTS = siteHostsFromEnv()

/**
 * Главная сайта mono. Собственный виджет студии: продаёт сайты, дизайн и
 * AI-агентов, поэтому сценарий — заявка (`lead`), а не запись. Дату
 * у клиента не спрашиваем, вместо услуги — цель («сайт», «дизайн», «ИИ-агент»).
 *
 * Заявки уходят в тот же чат, что и демо, — TELEGRAM_CHAT_ID. Отдельный
 * `telegram_chat_id` здесь не задан намеренно: у студии один общий чат.
 */
const MONO_MAIN: PilotClient = {
  api_key: monoMainClient.api_key,
  name: monoMainClient.name,
  // Боевой домен Render и localhost для локальных проверок (isPilotOriginAllowed).
  domain: monoMainClient.domain,
  domains: [...(monoMainClient.domains ?? []), ...SITE_HOSTS],
  lang: 'ru',
  mode: 'lead',
  leadButton: monoMainClient.leadButton,
  quickReplies: monoMainClient.quickReplies,
  welcomeMessage: monoMainClient.welcomeMessage,
  avatarUrl: monoMainClient.avatarUrl,
  theme: monoMainClient.theme,
  greeting: monoMainClient.greeting,
  knowledge: monoMainClient.knowledge,
}

/**
 * Английская главная студии (/en, /en/concierge). Отдельный ключ, а не lang в
 * сниппете: виджет запрашивает оформление и язык у /api/widget/config по
 * api_key, и один и тот же ключ не может отвечать по-русски и по-английски.
 *
 * База знаний английская и в USD: клиенту с запада бессмысленно читать ответы
 * про «от $2,000». Домен тот же, что у русского клиента, — это тот же сайт.
 */
const MONO_MAIN_EN: PilotClient = {
  api_key: monoMainEnClient.api_key,
  name: monoMainEnClient.name,
  domain: monoMainEnClient.domain,
  domains: [...(monoMainEnClient.domains ?? []), ...SITE_HOSTS],
  lang: 'en',
  mode: 'lead',
  leadButton: monoMainEnClient.leadButton,
  quickReplies: monoMainEnClient.quickReplies,
  welcomeMessage: monoMainEnClient.welcomeMessage,
  avatarUrl: monoMainEnClient.avatarUrl,
  theme: monoMainEnClient.theme,
  greeting: monoMainEnClient.greeting,
  knowledge: monoMainEnClient.knowledge,
}

/**
 * Реестр пилотных клиентов. Новый клиент — новый файл в content/clients/
 * и одна строка здесь.
 */
export const PILOT_CLIENTS: PilotClient[] = [
  DENTAL_HOUSE,
  KITCHEN_SHOP,
  HOTEL_SUPPORT,
  HOTEL_DEMO,
  RESTAURANT_DEMO,
  BEAUTY_DEMO,
  AUTO_DEMO,
  WINERY_DEMO,
  MONO_MAIN,
  MONO_MAIN_EN,
]

/**
 * Ключ виджета на главной. app/page.tsx берёт его отсюда, а не из строки в
 * разметке: сменили ключ в JSON — сниппет на странице обновился сам.
 */
export const MONO_MAIN_API_KEY = MONO_MAIN.api_key

/** Ключ английского виджета: /en и /en/concierge подключают его, а не RU-ключ. */
export const MONO_MAIN_EN_API_KEY = MONO_MAIN_EN.api_key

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
/** Домен из конфига к сравнимому хосту: без схемы, порта, www и пути. */
function normalizeHost(value: string | undefined): string {
  if (!value) return ''

  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^www\./, '')
}

/**
 * Проверка домена для пилотных клиентов. Демо и клиенты без domain пропускают
 * проверку: виджет на демо-странице грузится с нашего же домена, а локальные
 * проверки идут с localhost.
 *
 * `domain` — основной хост, `domains` — дополнительные (staging, localhost,
 * 127.0.0.1). Пустой список хостов означает «не запираем»: один битый домен в
 * конфиге не должен ронять чат на всём сайте клиента.
 */
export function isPilotOriginAllowed(client: PilotClient, origin: string | null, referer: string | null): boolean {
  if (client.demo) return true

  const allowed = [client.domain, ...(client.domains ?? [])]
    .map(normalizeHost)
    .filter((host) => host.length > 0)

  if (allowed.length === 0) return true

  const hosts = [origin, referer]
    .filter((value): value is string => Boolean(value))
    .map((value) => {
      try {
        return new URL(value).hostname.toLowerCase().replace(/^www\./, '')
      } catch {
        return ''
      }
    })

  return hosts.some((host) => allowed.some((entry) => host === entry || host.endsWith(`.${entry}`)))
}
