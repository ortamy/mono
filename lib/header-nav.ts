/**
 * Содержимое шапки: пункты меню, контекстные ссылки раздела, CTA и подписи.
 *
 * Всё, что видно в шапке, берётся отсюда — одна точка правды для всех страниц.
 * Правила, которые держат шапку консистентной:
 *
 *  1. Логотип всегда ведёт на «/» — главную студии mono. (см. components/site-header.tsx).
 *     Продукт AI-консьержа живёт отдельно, на /concierge: бренд и продукт
 *     разделены, поэтому с продуктового лендинга на студию ведёт пункт меню
 *     «Разработка под ключ» и кросс-ссылка внизу страницы.
 *  2. CTA почти везде одна и та же фраза («Обсудить проект»), меняется только
 *     адресат, и он детерминирован: ближайшая форма заявки на текущей странице,
 *     иначе страница контактов. Исключение — продуктовый лендинг (/concierge и
 *     его EN-двойник /en/concierge): там продаётся подписка, поэтому кнопка
 *     называется «Попробовать бесплатно» / «Start free» и ведёт в /register,
 *     туда же, куда и hero-кнопка лендинга.
 *  3. Контекстные ссылки раздела не могут быть битыми: якоря объявлены здесь
 *     рядом с разделом, и их наличие проверяет tests/site-header.test.mts.
 *  4. Колонки меню — по размеру бизнеса (малый / средний / крупный) плюс
 *     «Компания»: клиент знает свой размер, а не названия продуктов. Внутри
 *     колонки стоят продукты этого сегмента. Всё, что не поместилось в четыре
 *     колонки (/pricing, /agentic, демо, /partners, юридические страницы),
 *     живёт в подвале — там же, где раньше, и меню от этого не становится
 *     шестиколоночным.
 */
import { agentsHomePath, type Lang } from '@/lib/locale';
import { normalizePath } from '@/lib/sections';

export interface HeaderLink {
  label: string;
  href: string;
  /** Внешняя ссылка — target=_blank + rel. */
  external?: boolean;
  /** Микро-подпись справа: размер бизнеса (SMB / MID / ENT) или тариф. */
  badge?: string;
  /** Выделенный продуктовый пункт, а не обычная строка списка. */
  featured?: boolean;
  /**
   * Заголовок подгруппы внутри колонки: печатается перед этой ссылкой и
   * открывает новый блок списка. Меню держит четыре колонки, как подвал, а
   * «Компания» внутри себя — ещё и блок «Работы»: так /design, /web и /audit
   * остаются в меню, но не требуют пятой колонки, которая сжала бы остальные
   * ниже их подписей.
   */
  subgroup?: string;
}

export interface NavGroup {
  title: string;
  links: HeaderLink[];
}

export const TELEGRAM = 'https://t.me/mono_supporty';
export const EMAIL = 'monoai_support@proton.me';
// WhatsApp — второй канал связи для клиентов без Telegram (номер тот же, что в
// data/site.json). Экспортируется рядом с TELEGRAM/EMAIL, чтобы подвал и формы
// не собирали контакт из разных мест.
export const WHATSAPP = 'https://wa.me/995501442150';

/* ------------------------------- пункты меню ------------------------------ */

const GROUPS: Record<'ru' | 'en', NavGroup[]> = {
  ru: [
    {
      // «Малый бизнес» — первая колонка нового меню. Раньше размер бизнеса жил
      // в «Решениях» одной строкой-входом на /solutions, а продукты — отдельной
      // колонкой «Продукты». Теперь размер — это колонка, и внутри неё стоят
      // продукты, которые сегмент покупает. SMB покупает готовое (консьерж,
      // голосовой администратор, агенты), а не «платформу», поэтому здесь
      // только живые продуктовые страницы. Хаб /solutions из меню ушёл: он
      // продаёт всю лестницу сразу и остаётся входом с главной и с /concierge.
      title: 'Малый бизнес',
      links: [
        // «AI Консьерж» — отдельный сайт продукта (/concierge), а не главная
        // студии: бренд mono. и продукт AI Concierge разделены.
        { label: 'AI Консьерж', href: '/concierge' },
        // «Голосовой AI» — отдельный продукт для B2B, страница публичная.
        { label: 'Голосовой AI', href: '/voice' },
        // «Agents» — подпись совпадает с EN-колонкой: структура должна читаться
        // как одна сетка в обеих локалях, а не как перевод на месте.
        { label: 'Agents', href: '/agents' },
      ],
    },
    {
      // «Средний бизнес» — вторая колонка. Все три продукта пока заглушки
      // «В разработке» (lib/dev-pages.ts → components/in-development.tsx):
      // ссылки ведут на настоящие страницы с CTA в /contact, а не в 404.
      // Так меню описывает будущую линейку, а лид всё равно доходит до формы.
      title: 'Средний бизнес',
      links: [
        { label: 'Агентная система', href: '/mid-market/agentic-system' },
        { label: 'Customer AI Team', href: '/mid-market/customer-ai-team' },
        { label: 'Growth AI Team', href: '/mid-market/growth-ai-team' },
      ],
    },
    {
      // «Крупный бизнес» — третья колонка. Agent OS остаётся флагманом (у него
      // ещё и отдельный таб в шапке), Custom Architecture — high-ticket лендинг
      // /enterprise, A.R.G.U.S. — новая заглушка /enterprise/argus.
      // data/offers.ts пока называет Agent OS средним уровнем за $5,000: это
      // расхождение осознанное, прайс и лендинги в этой правке не трогаем —
      // офферную лестницу чиним отдельно, вместе с позиционированием.
      title: 'Крупный бизнес',
      links: [
        { label: 'Agent OS', href: '/agent-os' },
        { label: 'Custom Architecture', href: '/enterprise' },
        { label: 'A.R.G.U.S.', href: '/enterprise/argus' },
      ],
    },
    {
      // «Компания» — кто мы и обязательные документы. Блок «Работы» остаётся
      // подгруппой: /design, /web и /audit живут только в этом меню (подвал и
      // шапка на них не ссылаются), а пятой колонкой они снова сжали бы
      // остальные ниже их подписей. Подвал повторяет не весь набор, а колонки
      // по размеру бизнеса: /pricing, /agentic, демо, /partners и юридические
      // страницы из меню ушли и остались только в подвале.
      title: 'Компания',
      links: [
        { label: 'Обо мне', href: '/about' },
        // «Кейсы» — отдельная страница живых демо и продуктовых сценариев.
        { label: 'Кейсы', href: '/cases' },
        // Блог — редакционный раздел студии, а не витрина проектов.
        { label: 'Блог', href: '/blog' },
        { label: 'Контакты', href: '/contact' },
        { label: 'Политика', href: '/privacy' },
        { subgroup: 'Работы', label: 'Аудит', href: '/audit' },
        // «Дизайн» — бывшее «Портфолио»: раздел /design остаётся, меняется
        // только подпись, чтобы пункт читался как направление, а не как архив.
        { label: 'Дизайн', href: '/design' },
        // «AI Development» — бывший «Web»: подпись отражает суть направления,
        // адрес /web не меняется, чтобы не ломать внешние ссылки.
        { label: 'AI Development', href: '/web' },
      ],
    },
  ],
  en: [
    {
      // Small business: the first business-size column. The size owns the
      // column and the products this segment buys live inside it. Business
      // sizes are no longer a single entry pointing at the /en/solutions hub:
      // the hub still sells the whole ladder and stays the entry from the home
      // page and from /en/concierge.
      title: 'Small business',
      links: [
        { label: 'AI Concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'Agents', href: '/en/agents' },
      ],
    },
    {
      // Mid-market products are placeholders for now (lib/dev-pages.ts): every
      // href opens a real "in development" page with a contact CTA instead of a
      // 404, so the menu can describe the upcoming line today.
      title: 'Mid-market',
      links: [
        { label: 'Agentic System', href: '/en/mid-market/agentic-system' },
        { label: 'Customer AI Team', href: '/en/mid-market/customer-ai-team' },
        { label: 'Growth AI Team', href: '/en/mid-market/growth-ai-team' },
      ],
    },
    {
      // Enterprise: Agent OS stays the flagship (and keeps its own header tab),
      // Custom Architecture is the EN twin of /enterprise, A.R.G.U.S. is the
      // new /en/enterprise/argus placeholder.
      title: 'Enterprise',
      links: [
        { label: 'Agent OS', href: '/en/agent-os' },
        { label: 'Custom Architecture', href: '/en/enterprise' },
        { label: 'A.R.G.U.S.', href: '/en/enterprise/argus' },
      ],
    },
    {
      // Company + the Work block. Work stays a subgroup rather than a fifth
      // column: /en/web is in the sitemap and this menu is its main entry,
      // while a fifth column would squeeze four tracks below their labels.
      title: 'Company',
      links: [
        { label: 'About', href: '/en/about' },
        { label: 'Cases', href: '/en/cases' },
        { label: 'Blog', href: '/en/blog' },
        { label: 'Contact', href: '/en/contact' },
        { label: 'Privacy', href: '/en/privacy' },
        { subgroup: 'Work', label: 'AI Development', href: '/en/web' },
      ],
    },
  ],
};

export function navGroups(lang: Lang): NavGroup[] {
  // KA-страницы содержат русский текст, поэтому и меню русское: грузинские
  // подписи ведут на заглушки /ka/*, а такой выбор пользователю не объяснить.
  return lang === 'en' ? GROUPS.en : GROUPS.ru;
}

/**
 * Запасной инлайн-набор шапки для страниц без своих якорей.
 *
 * Это не «первые N пунктов», а осознанная витрина: на десктопе пользователь
 * должен видеть продукты, цены и кейсы без открытия бургера. Полный набор
 * групп рендерит SiteMenu — он теперь всегда присутствует в SSR-разметке.
 */
const TOP_LINKS: Record<'ru' | 'en', HeaderLink[]> = {
  ru: [
    { label: 'Консьерж', href: '/concierge' },
    { label: 'Агенты', href: '/agents' },
    { label: 'Agentic AI', href: '/agentic' },
    { label: 'Голосовой AI', href: '/voice' },
    { label: 'Цены', href: '/pricing' },
    { label: 'Кейсы', href: '/cases' },
    { label: 'Дизайн', href: '/design' },
  ],
  en: [
    { label: 'Concierge', href: '/en/concierge' },
    { label: 'Agents', href: '/en/agents' },
    { label: 'Agentic AI', href: '/en/agentic' },
    { label: 'Voice AI', href: '/en/voice' },
    { label: 'Pricing', href: '/en/pricing' },
    { label: 'Cases', href: '/en/cases' },
    { label: 'AI Development', href: '/en/web' },
  ],
};

export function topLinks(lang: Lang): HeaderLink[] {
  return lang === 'en' ? TOP_LINKS.en : TOP_LINKS.ru;
}

/* ------------------------- контекстные ссылки раздела ---------------------- */

/**
 * Якоря лендингов (на них ссылаются «сразу к блоку»). На страницах кейсов
 * якоря получают абсолютный путь: /agents/work/x + #work не существует.
 */
const SECTION_ANCHORS: Record<string, Record<'ru' | 'en', HeaderLink[]>> = {
  agents: {
    ru: [
      { label: 'Возможности', href: '#chatbot' },
      { label: 'Кейсы', href: '#work' },
      { label: 'Тарифы', href: '#pricing' },
      { label: 'FAQ', href: '#faq' },
    ],
    en: [
      { label: 'Capabilities', href: '#chatbot' },
      { label: 'Cases', href: '#work' },
      { label: 'Pricing', href: '#pricing' },
      { label: 'FAQ', href: '#faq' },
    ],
  },
  design: {
    ru: [
      { label: 'Работы', href: '#work' },
      { label: 'Услуги', href: '#services' },
      { label: 'Обо мне', href: '#about' },
      { label: 'Контакты', href: '#contact' },
    ],
    en: [
      { label: 'Work', href: '#work' },
      { label: 'Services', href: '#services' },
      { label: 'About', href: '#about' },
      { label: 'Contact', href: '#contact' },
    ],
  },
  audit: {
    ru: [
      { label: 'Что входит', href: '#includes' },
      { label: 'Как это работает', href: '#how' },
      { label: 'Кейсы', href: '/design' },
    ],
    en: [
      { label: 'Included', href: '#includes' },
      { label: 'How it works', href: '#how' },
      { label: 'Cases', href: '/design' },
    ],
  },
  // Лендинг продукта: якоря ведут по его собственным блокам, а «Тарифы» —
  // на тот же #pricing, что и карточки тарифов. Страница тарифов /pricing
  // существует отдельно (туда ведёт кнопка «Все тарифы»), но в шапке нужен
  // переход к блоку, а не уход с лендинга.
  concierge: {
    ru: [
      { label: 'Как это работает', href: '#how' },
      { label: 'Тарифы', href: '#pricing' },
      { label: 'Аудит сайта', href: '#audit' },
    ],
    en: [
      { label: 'How it works', href: '#how' },
      { label: 'Pricing', href: '#pricing' },
      { label: 'Site audit', href: '#audit' },
    ],
  },
};

function anchorsWithBase(links: HeaderLink[], base: string): HeaderLink[] {
  if (!base) return links;
  return links.map((l) => (l.href.startsWith('#') ? { ...l, href: `${base}${l.href}` } : l));
}

export function sectionLinks(pathname: string, lang: Lang): HeaderLink[] {
  const path = normalizePath(pathname);
  const locale: 'ru' | 'en' = lang === 'en' ? 'en' : 'ru';

  if (path === '/agents' || path.startsWith('/agents/') || path.startsWith('/en/agents')) {
    // На странице кейса якоря живут на домашней странице раздела.
    const onCase = path.includes('/agents/work/');
    const base = onCase ? agentsHomePath(lang) : '';
    return anchorsWithBase(SECTION_ANCHORS.agents[locale], base);
  }

  if (path === '/design' || path.startsWith('/design/')) {
    const onCase = path.includes('/design/work/');
    return anchorsWithBase(SECTION_ANCHORS.design[locale], onCase ? '/design/' : '');
  }

  if (path === '/audit' || path.startsWith('/audit/')) {
    return SECTION_ANCHORS.audit[locale];
  }

  if (path === '/concierge' || path.startsWith('/concierge/') || path === '/en/concierge' || path.startsWith('/en/concierge/')) {
    return SECTION_ANCHORS.concierge[locale];
  }

  // /en/pricing — витрина тарифов: собственных якорей у неё нет, поэтому в
  // шапке общий набор EN-ссылок (те же четыре пункта, что и в меню).
  if (path === '/en/pricing' || path.startsWith('/en/pricing/')) {
    return topLinks(lang);
  }

  // /stack раньше показывал якоря агентов (#chatbot, #work…), которых на
  // странице нет — четыре мёртвые ссылки. Теперь у него общий набор.
  return topLinks(lang);
}

/* ---------------------------------- CTA ---------------------------------- */

export interface HeaderCta {
  label: string;
  /**
   * Короткая подпись для мобильной шапки (до 768px).
   *
   * Полная фраза («Попробовать бесплатно», 20 символов) в шапке на 375px не
   * влезает: кнопка сжимается до ширины самого длинного слова и переносится на
   * две строки. Вместо того чтобы прятать главное действие в бургер, на узких
   * экранах показываем смысл в одном коротком слове — кнопка остаётся на виду,
   * ведёт туда же и не ломает высоту шапки. Полная подпись возвращается с md
   * (768px), где места достаточно.
   */
  shortLabel: string;
  href: string;
  external?: boolean;
}

/**
 * Одна фраза на весь сайт. Адресат детерминирован:
 *  - /concierge и /en/concierge (продуктовые лендинги) → бесплатный старт /register;
 *  - все остальные страницы → официальный Telegram-аккаунт поддержки, внешняя
 *    ссылка с target=_blank (components/site-header.tsx рендерит external-ветку).
 *
 * Формы заявок на страницах остаются рабочими; рядом с ними есть прямая ссылка
 * на Telegram. Шапка больше не скроллит к форме: единственное действие — диалог
 * с поддержкой, поэтому поведение одинаково на всех страницах.
 *
 * `label` — подпись для широкой шапки, `shortLabel` — для мобильной (до 768px).
 * Адресат у обеих подписей один: сокращаем текст, а не действие.
 */
export function ctaFor(pathname: string, lang: Lang): HeaderCta {
  const path = normalizePath(pathname);

  if (lang === 'en') {
    if (path === '/en/concierge' || path.startsWith('/en/concierge/')) {
      return { label: 'Start free', shortLabel: 'Start', href: '/register' };
    }
    return { label: 'Discuss project', shortLabel: 'Discuss', href: TELEGRAM, external: true };
  }

  if (lang === 'ka') {
    return { label: 'Обсудить проект', shortLabel: 'Обсудить', href: TELEGRAM, external: true };
  }

  // Продуктовый лендинг продаёт подписку, а не проект: его CTA — бесплатный старт.
  if (path === '/concierge' || path.startsWith('/concierge/')) {
    return { label: 'Попробовать бесплатно', shortLabel: 'Начать', href: '/register' };
  }

  return { label: 'Обсудить проект', shortLabel: 'Обсудить', href: TELEGRAM, external: true };
}

/* --------------------------------- подписи --------------------------------- */

export interface HeaderCopy {
  nav: string;
  menu: string;
  openMenu: string;
  closeMenu: string;
  mainMenu: string;
  lang: string;
  cabinet: string;
  /** Кнопка-аватар авторизованного пользователя (aria-label). */
  accountMenu: string;
  /** Пункты меню профиля. */
  dashboard: string;
  settings: string;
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
  /** Блок «не знаете, с чего начать» в меню на широком экране. */
  promoTitle: string;
  promoText: string;
  /**
   * Флагманский продуктовый таб в шапке и его микро-бейдж. Бейдж называет
   * сегмент (средний бизнес), а не «Enterprise»: с колонкой «Решения» по
   * размеру бизнеса таб не должен продавать Agent OS как enterprise-оффер.
   */
  agentOs: string;
  agentOsBadge: string;
}

const COPY: Record<'ru' | 'en', HeaderCopy> = {
  ru: {
    nav: 'Разделы',
    menu: 'Меню',
    openMenu: 'Открыть меню',
    closeMenu: 'Закрыть меню',
    mainMenu: 'Основное меню',
    lang: 'Язык сайта',
    cabinet: 'Кабинет',
    accountMenu: 'Меню профиля',
    dashboard: 'Личный кабинет',
    settings: 'Настройки',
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
    promoTitle: 'Не знаете, с чего начать?',
    promoText: 'Разберём задачу и скажем, что даст результат быстрее всего.',
    agentOs: 'Agent OS',
    agentOsBadge: 'Средний бизнес',
  },
  en: {
    nav: 'Sections',
    menu: 'Menu',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    mainMenu: 'Main menu',
    lang: 'Site language',
    cabinet: 'Dashboard',
    accountMenu: 'Profile menu',
    dashboard: 'Dashboard',
    settings: 'Settings',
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
    promoTitle: 'Not sure where to start?',
    promoText: 'Tell us the task — we will say what moves the needle fastest.',
    agentOs: 'Agent OS',
    agentOsBadge: 'Mid-market',
  },
};

export function headerCopy(lang: Lang): HeaderCopy {
  return lang === 'en' ? COPY.en : COPY.ru;
}
