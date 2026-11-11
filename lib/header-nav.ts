/**
 * Содержимое шапки: пункты меню, выпадающие списки, CTA и подписи.
 *
 * Одна точка правды для всех страниц (2026-11-10). Навигация больше не делит
 * продукты по размеру бизнеса: сайт продаёт единый Маркетплейс AI-агентов, и
 * клиент приходит не «я средний бизнес», а «мне нужен агент» или «мне нужна
 * моя отрасль».
 *
 * Правила, которые держат шапку консистентной:
 *
 *  1. Меню — ровно четыре пункта и одна кнопка:
 *       Каталог агентов · Agent OS · Решения · Компания   [Проверить сайт]
 *     «Каталог агентов» и «Agent OS» — прямые ссылки. «Решения» и «Компания» —
 *     компактные выпадающие списки: это разделы из нескольких страниц, а не
 *     одна страница.
 *  2. Никакого легаси студии: A.R.G.U.S., ИИ-консалтинг, Корпоративная ОС,
 *     Омниканальный ИИ, Движок выручки, Голосовой AI и ИИ-аудит сняты с
 *     глобального меню. Страницы остаются живыми и индексируемыми — на них
 *     по-прежнему ведут внутренние ссылки, — но шапка больше не продаёт услуги
 *     студии.
 *  3. «ИИ-аудит» и «AI-поиск» не являются пунктами выпадающего меню. Аудит
 *     живёт продуктом на /ai-audience и в подвале; AI-поиск — это действие
 *     шапки («Проверить сайт» → /ai-search), а не раздел навигации.
 *  4. Кнопка одна на весь сайт и ведёт на /ai-search. Это вход в бесплатный
 *     сканер: он показывает ценность до оплаты и работает на всех страницах.
 *     Подпись меняется только по ширине экрана (полная / короткая), а не по
 *     маршруту: поведение шапки не должно зависеть от того, где стоит клиент.
 *  5. Подписи — не длиннее двух слов (docs/ui/RULES.md §1); пункты меню хоть и
 *     не кнопки, держат тот же лимит, чтобы шапка оставалась строкой, а не
 *     абзацем.
 *  6. Ссылки не могут быть битыми: у каждого href есть страница на диске.
 *     Наличие проверяет tests/site-header.test.mts. «Все отрасли» ведёт на
 *     /industries — индекс отраслевых лендингов, а не на удалённый /solutions.
 */
import type { Lang } from '@/lib/locale';

export interface HeaderLink {
  label: string;
  href: string;
}

export interface BarNavItem {
  id: BarNavId;
  label: string;
  /** Прямая ссылка; у пункта с выпадашкой не задана. */
  href?: string;
  /** Ссылки выпадающего списка; у прямого пункта не заданы. */
  links?: HeaderLink[];
}

export type BarNavId = 'catalog' | 'agentOs' | 'solutions' | 'company';

export const TELEGRAM = 'https://t.me/mono_supporty';
// Общий адрес студии: подвал, мобильное меню, JSON-LD и юридические страницы.
export const EMAIL = 'hello@getmono.site';
// Партнёрский контур — отдельный адрес: вопросы агентств и выплат не должны
// попадать в общий инбокс и смешиваться с поддержкой клиентов.
export const PARTNER_EMAIL = 'partner@getmono.site';
// WhatsApp — второй канал связи для клиентов без Telegram.
export const WHATSAPP = 'https://wa.me/995501442150';

/* ------------------------------- пункты меню ------------------------------ */

/**
 * «Решения»: три коммерческих отраслевых лендинга плюс индекс всех отраслей.
 *
 * Ссылки ведут на /for-*, а не на демо-сайты: демо отвечает «как это
 * выглядит», а продаёт страница отрасли. EN-подписи ведут на те же русские
 * лендинги — английских копий у отраслевых офферов пока нет; это то же узкое
 * исключение, что было в шапке до 2026-11-10.
 */
const INDUSTRY_LINKS: Record<'ru' | 'en', HeaderLink[]> = {
  ru: [
    { label: 'Для стоматологий', href: '/for-dental' },
    { label: 'Для отелей', href: '/for-hotels' },
    { label: 'Для юристов', href: '/for-legal' },
    { label: 'Все отрасли', href: '/industries' },
  ],
  en: [
    { label: 'Dental clinics', href: '/for-dental' },
    { label: 'Hotels', href: '/for-hotels' },
    { label: 'Law firms', href: '/for-legal' },
    { label: 'All industries', href: '/en/industries' },
  ],
};

export function industryLinks(lang: Lang): HeaderLink[] {
  return lang === 'en' ? INDUSTRY_LINKS.en : INDUSTRY_LINKS.ru;
}

/**
 * «Компания» — пять страниц студии. Политика и условия сняты с выпадашки:
 * юридические документы живут в нижней панели подвала, это не пункт продажи.
 * Порядок — путь клиента: кто вы → что сделали → что пишете → как заработать
 * с вами → как связаться.
 */
const COMPANY_LINKS: Record<'ru' | 'en', HeaderLink[]> = {
  ru: [
    { label: 'Обо мне', href: '/about' },
    { label: 'Сценарии', href: '/cases' },
    { label: 'Блог', href: '/blog' },
    { label: 'Партнёрам', href: '/partners' },
    { label: 'Контакты', href: '/contact' },
  ],
  en: [
    { label: 'About', href: '/en/about' },
    { label: 'Scenarios', href: '/en/cases' },
    { label: 'Blog', href: '/en/blog' },
    { label: 'Partners', href: '/en/partners' },
    { label: 'Contact', href: '/en/contact' },
  ],
};

export function companyLinks(lang: Lang): HeaderLink[] {
  return lang === 'en' ? COMPANY_LINKS.en : COMPANY_LINKS.ru;
}

/**
 * Четыре пункта шапки. Ровно четыре: пятый снова превращает хром в строку из
 * десяти ссылок. Полного мега-меню больше нет — мобильная версия показывает
 * те же четыре пункта, а не второй набор ссылок.
 */
export function barNav(lang: Lang): BarNavItem[] {
  const copy = headerCopy(lang);
  const en = lang === 'en';

  return [
    {
      id: 'catalog',
      label: copy.catalog,
      // Каталог — отдельная e-commerce-страница, а не якорь на главной.
      href: en ? '/en/agents' : '/agents',
    },
    {
      id: 'agentOs',
      label: copy.agentOs,
      // Agent OS продаётся на /pricing: оффер, тарифы и пул кредитов.
      href: en ? '/en/pricing' : '/pricing',
    },
    { id: 'solutions', label: copy.solutions, links: industryLinks(lang) },
    { id: 'company', label: copy.company, links: companyLinks(lang) },
  ];
}

/* ---------------------------------- CTA ---------------------------------- */

export interface HeaderCta {
  label: string;
  /**
   * Короткая подпись для мобильной шапки (до 768px): полная фраза не влезает
   * на 375px и переносится. Сокращается текст, а не действие: адрес тот же.
   */
  shortLabel: string;
  href: string;
}

/**
 * Одна кнопка на весь сайт — «Проверить сайт» → /ai-search.
 *
 * Раньше CTA зависела от маршрута (на продуктовых лендингах вела в /register).
 * С 2026-11-10 шапка продаёт один вход в продукт: бесплатный сканер сайта.
 * Поэтому `pathname` больше не влияет на результат; параметр оставлен, чтобы
 * не менять сигнатуру вызовов и тестов.
 */
export function ctaFor(_pathname: string, lang: Lang): HeaderCta {
  if (lang === 'en') {
    return { label: 'Check site', shortLabel: 'Check', href: '/en/ai-search' };
  }

  // KA-страницы содержат русский текст — и кнопка русская, и адрес RU.
  return { label: 'Проверить сайт', shortLabel: 'Проверить', href: '/ai-search' };
}

/* --------------------------------- подписи --------------------------------- */

export interface HeaderCopy {
  nav: string;
  menu: string;
  openMenu: string;
  closeMenu: string;
  mainMenu: string;
  lang: string;
  /** «Войти» — гостевая точка входа в шапке и в мобильном меню. */
  login: string;
  /** Кнопка-аватар авторизованного пользователя (aria-label). */
  accountMenu: string;
  /** Пункты меню профиля. */
  dashboard: string;
  settings: string;
  /** Купленные агенты Marketplace: отдельный экран в кабинете. */
  myAgents: string;
  adminPanel: string;
  adminRole: string;
  signOut: string;
  /** Длинные формы — для aria-label иконки в баре. */
  telegram: string;
  email: string;
  /** Короткие — для кнопок в меню, чтобы они влезали в одну строку. */
  telegramShort: string;
  emailShort: string;
  themeDark: string;
  themeLight: string;
  logoAria: string;
  /** «Каталог агентов» — первый пункт шапки. */
  catalog: string;
  /** Agent OS — флагманский продукт, ведёт на /pricing. */
  agentOs: string;
  /** «Решения» — отраслевые лендинги. */
  solutions: string;
  company: string;
}

const COPY: Record<'ru' | 'en', HeaderCopy> = {
  ru: {
    nav: 'Разделы',
    menu: 'Меню',
    openMenu: 'Открыть меню',
    closeMenu: 'Закрыть меню',
    mainMenu: 'Основное меню',
    lang: 'Язык сайта',
    login: 'Войти',
    accountMenu: 'Меню профиля',
    dashboard: 'Личный кабинет',
    settings: 'Настройки',
    myAgents: 'Мои агенты',
    adminPanel: 'Админ-панель',
    adminRole: 'Администратор',
    signOut: 'Выйти',
    telegram: 'Написать в Telegram',
    email: 'Написать на почту',
    telegramShort: 'Telegram',
    emailShort: 'Почта',
    themeDark: 'Включить чёрную тему',
    themeLight: 'Включить белую тему',
    logoAria: 'mono. — на главную',
    catalog: 'Каталог агентов',
    agentOs: 'Agent OS',
    solutions: 'Решения',
    company: 'Компания',
  },
  en: {
    nav: 'Sections',
    menu: 'Menu',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    mainMenu: 'Main menu',
    lang: 'Site language',
    login: 'Sign in',
    accountMenu: 'Profile menu',
    dashboard: 'Dashboard',
    settings: 'Settings',
    myAgents: 'My agents',
    adminPanel: 'Admin panel',
    adminRole: 'Administrator',
    signOut: 'Sign out',
    telegram: 'Message on Telegram',
    email: 'Send an email',
    telegramShort: 'Telegram',
    emailShort: 'Email',
    themeDark: 'Switch to dark theme',
    themeLight: 'Switch to light theme',
    logoAria: 'mono. — home',
    catalog: 'Agent catalog',
    agentOs: 'Agent OS',
    solutions: 'Solutions',
    company: 'Company',
  },
};

export function headerCopy(lang: Lang): HeaderCopy {
  return lang === 'en' ? COPY.en : COPY.ru;
}
