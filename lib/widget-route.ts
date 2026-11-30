import { normalizePath } from './sections'

/**
 * Контекст виджета по URL — единственный источник правды.
 *
 * Раньше ключ клиента передавался страницей (`<WidgetLauncher apiKey=…>`):
 * главная студии монтировала виджет только на /concierge, а демо-страницы — на
 * своих ключах. Стоило виджету переехать в общий layout, как контекст начал
 * «протекать»: на страницу студии попадал демо-клиент (tooth-брендинг и
 * sk_demo_dental), а на демо мог остаться ключ студии после мягкой навигации.
 *
 * Теперь маршрут сам говорит, чей это виджет. Модуль изоморфный: его импортирует
 * `components/widget/global-widget.tsx` (клиентский компонент с usePathname),
 * поэтому здесь нет ни серверных модулей, ни импорта `lib/pilot-clients.ts` —
 * тот тянет базы знаний всех демо в клиентский бандл.
 *
 * Ключи продублированы строками намеренно (они и так публичны: попадают в
 * `data-api-key` открытой страницы). Согласованность с content/*.json и
 * lib/pilot-clients.ts стережёт tests/widget-route.test.mts: разъехавшийся ключ
 * уронит тест, а не выдаст посетителю чужой брендинг.
 */

/**
 * Язык маршрута. Он уходит и в подпись серверной кнопки-заглушки, и в
 * `data-lang` скрипта виджета: на своих страницах это единственный источник
 * правды, иначе застрявший в localStorage выбор перебивал бы /en и /ka.
 */
export type WidgetRouteLang = 'ru' | 'ka' | 'en'

/** Что виджету нужно знать о текущем маршруте. */
export interface WidgetRouteContext {
  /** Публичный ключ клиента: по нему /api/widget/config отдаёт брендинг и базу знаний. */
  apiKey: string
  /**
   * Язык маршрута: подпись кнопки и data-lang для public/widget.js. Сам чат
   * берёт язык приветствия из конфига по этому же ?lang=.
   */
  lang: WidgetRouteLang
  /**
   * Показывать ли проактивный тизер рядом с лаунчером. На /ai-search он
   * перекрывает CTA аудита на мобильном, поэтому там остаётся только кнопка.
   * `false` — тизер выключен; отсутствие поля — включён (поведение по умолчанию).
   */
  teaser?: boolean
}

/**
 * Внутренние разделы: на них виджета нет.
 *
 * /admin и /dashboard — служебные панели, где чат студии мешает работе.
 * /ai-agents/clinics-hotels — кампанийный лендинг со своим CTA и формой аудита: плавающий
 * консьерж конкурирует с ним за клик и уводит в другой продукт.
 */
const INTERNAL_PREFIXES = ['/admin', '/dashboard'] as const

/** Кампанийные страницы без плавающего консьержа (RU и EN-двойник). */
const AGENTIC_PREFIXES = ['/ai-agents/clinics-hotels', '/en/ai-agents/clinics-hotels'] as const

/**
 * /agent-os — флагманский Enterprise-лендинг с единственным CTA в Telegram.
 * Плавающий консьерж студии конкурирует за клик и говорит по-русски на
 * английской версии, поэтому на обеих копиях его нет.
 */
const AGENT_OS_PREFIXES = ['/agent-os', '/en/agent-os'] as const

/**
 * /enterprise и /en/enterprise — high-ticket лендинги Agentic OS с единственным
 * CTA в Telegram. Плавающий консьерж студии здесь конкурирует за клик, поэтому
 * на обоих маршрутах его нет — как на /ai-agents/clinics-hotels.
 *
 * /enterprise-os — отдельный лендинг крупного сегмента с тем же единственным
 * CTA. Проверка идёт по границе сегмента, поэтому '/enterprise-os' не попадает
 * под префикс '/enterprise' сам по себе — адрес вписан явно.
 */
const ENTERPRISE_PREFIXES = ['/enterprise', '/en/enterprise', '/enterprise-os', '/en/enterprise-os'] as const

/**
 * /ai-search — лендинг с главным действием «проверить сайт». Виджет здесь
 * остаётся продуктом студии, но тизер «Есть вопросы? Я онлайн!» на 390 px
 * перекрывает CTA аудита. Поэтому маршрут получает `teaser: false`, а не
 * исключается целиком, как кампанийные страницы.
 */
const AEO_PREFIXES = ['/ai-search', '/en/ai-search'] as const

/**
 * /waitlist — кампанийный лендинг закрытого пилота с единственным CTA
 * «Получить доступ». Плавающий консьерж здесь конкурирует за клик и уводит
 * в другой продукт, поэтому страница исключена из виджета.
 */
const WAITLIST_PREFIXES = ['/waitlist'] as const

/**
 * Кампанийный лендинг /ai-agents/clinics-hotels. Проверка по границе сегмента, чтобы
 * /agentic-foo не считался исключением.
 */
export function isAgenticRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const path = normalizePath(pathname)
  return AGENTIC_PREFIXES.some((prefix) => underPrefix(path, prefix))
}

/**
 * Ключи основного сайта. Дублируют MONO_MAIN и MONO_MAIN_EN из
 * lib/pilot-clients.ts, потому что этот модуль попадает в клиентский бандл:
 * импорт pilot-clients затащил бы туда knowledge всех демо.
 */
const MONO_MAIN_API_KEY = 'sk_live_mono_main'
const MONO_MAIN_EN_API_KEY = 'sk_live_mono_main_en'

/**
 * Живые демо и их ключи. Список совпадает с pilot-клиентами в
 * lib/pilot-clients.ts (DENTAL_HOUSE, KITCHEN_SHOP, HOTEL_SUPPORT, HOTEL_DEMO,
 * RESTAURANT_DEMO, BEAUTY_DEMO, AUTO_DEMO, WINERY_DEMO).
 *
 * Шаблоны без базы знаний (/demo/guesthouse, /demo/autoservice) в списке нет:
 * у них нет своего клиента, и они получают ключ студии — страница живёт в
 * шапке и подвале mono., поэтому консьерж студии там уместнее чужого демо.
 */
const DEMO_API_KEYS: Readonly<Record<string, string>> = {
  'dental-house': 'sk_demo_dental',
  'kitchen-shop': 'sk_demo_kitchen',
  'hotel-support': 'sk_demo_hotel_support',
  hotel: 'sk_demo_hotel',
  restaurant: 'sk_demo_restaurant',
  beauty: 'sk_demo_beauty',
  auto: 'sk_demo_auto',
  winery: 'sk_demo_winery',
}

/**
 * Язык виджета у живых демо по умолчанию. У Dental House макет грузинский
 * (так же как `lang: "ka"` у пилотного клиента и в content/demos/dental-house.json):
 * посетитель должен попадать на чат на языке страницы, а не на русском.
 * У остальных демо канонический язык — русский, поэтому их здесь нет.
 */
const DEMO_DEFAULT_LANGS: Readonly<Record<string, WidgetRouteLang>> = {
  'dental-house': 'ka',
}

/** Совпадает ли путь с префиксом по границе сегмента: /admin, но не /administrator. */
function underPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

/**
 * Страница, на которой виджет рендерится. false — /admin/* и /dashboard/*,
 * а также вызовы без pathname (тогда лучше ничего не показать, чем угадать
 * контекст: см. usePathname, он может быть null до готовности роутера).
 */
export function isWidgetRouteExcluded(pathname: string | null | undefined): boolean {
  if (!pathname) return true
  const path = normalizePath(pathname)
  return (
    INTERNAL_PREFIXES.some((prefix) => underPrefix(path, prefix)) ||
    AGENTIC_PREFIXES.some((prefix) => underPrefix(path, prefix)) ||
    AGENT_OS_PREFIXES.some((prefix) => underPrefix(path, prefix)) ||
    ENTERPRISE_PREFIXES.some((prefix) => underPrefix(path, prefix)) ||
    WAITLIST_PREFIXES.some((prefix) => underPrefix(path, prefix))
  )
}

/**
 * Ключ и язык виджета для pathname. null — на внутренних страницах виджета нет.
 *
 * Порядок важен: сначала демо (там ключ клиента), потом языковые копии
 * студии (/en — отдельная база знаний в USD, /ka — грузинская копия), и
 * только затем русский ключ студии — он же запасной для всех прочих публичных
 * страниц, включая /demo (витрину демо).
 */
export function resolveWidgetRoute(
  pathname: string | null | undefined,
): WidgetRouteContext | null {
  if (!pathname) return null
  const path = normalizePath(pathname)
  if (isWidgetRouteExcluded(path)) return null

  // /ai-search: виджет есть, но без тизера — он конкурирует с аудитом за клик.
  // Проверяем оба языка до веток /en и /ka, иначе EN-двойник получил бы
  // русский ключ или потерял флаг.
  if (AEO_PREFIXES.some((prefix) => underPrefix(path, prefix))) {
    const isEn = path === '/en/ai-search' || path.startsWith('/en/ai-search/')
    return {
      apiKey: isEn ? MONO_MAIN_EN_API_KEY : MONO_MAIN_API_KEY,
      lang: isEn ? 'en' : 'ru',
      teaser: false,
    }
  }

  // /demo/<slug>. Сама витрина /demo и шаблоны без клиента (/demo/guesthouse)
  // проваливаются ниже и получают ключ студии.
  if (path.startsWith('/demo/')) {
    const slug = path.slice('/demo/'.length).split('/')[0] ?? ''
    const demoKey = DEMO_API_KEYS[slug]
    if (demoKey) return { apiKey: demoKey, lang: DEMO_DEFAULT_LANGS[slug] ?? 'ru' }
  }

  // /en и /en/*: отдельный клиент MONO_MAIN_EN и английская подпись кнопки.
  if (path === '/en' || path.startsWith('/en/')) {
    return { apiKey: MONO_MAIN_EN_API_KEY, lang: 'en' }
  }

  // /ka и /ka/*: грузинская копия студии. Клиент тот же MONO_MAIN, а язык
  // маршрута — ka: от него зависят подпись кнопки, data-lang и ?lang= конфига.
  // Без этой ветки /ka проваливался в русский хвост и грузил RU-приветствие.
  if (path === '/ka' || path.startsWith('/ka/')) {
    return { apiKey: MONO_MAIN_API_KEY, lang: 'ka' }
  }

  return { apiKey: MONO_MAIN_API_KEY, lang: 'ru' }
}
