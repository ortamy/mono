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
 *     шестиколоночным. /audit, /design и /web сняты из меню 2026-11-01, но
 *     остаются живыми страницами, на них по-прежнему ведут контентные ссылки.
 *  5. Бейдж в строке — статус продукта, а не размер бизнеса и не тариф:
 *     «Бета»/«Beta» и «Скоро»/«Coming soon». Готовые продукты идут без бейджа.
 *     AI Audience — бесплатный для SMB и платный для остальных, но это тариф,
 *     а не статус, поэтому бейджа у продукта нет.
 */
import { agentsHomePath, type Lang } from '@/lib/locale';
import { normalizePath } from '@/lib/sections';

export interface HeaderLink {
  label: string;
  href: string;
  /** Внешняя ссылка — target=_blank + rel. */
  external?: boolean;
  /**
   * Статус продукта справа от подписи: «Бета» / «Beta» — продукт уже работает,
   * но ещё незрелый; «Скоро» / «Coming soon» — страница-заглушка есть, лендинга
   * нет. Готовый продукт бейджа не имеет: отсутствие статуса и значит «можно
   * покупать сегодня». Размер бизнеса сюда не возвращаем — он уже в заголовке
   * колонки, и дублировать его бейджем значит печатать одну мысль дважды.
   */
  badge?: string;
  /** Выделенный продуктовый пункт, а не обычная строка списка. */
  featured?: boolean;
  /**
   * Заголовок подгруппы внутри колонки: печатается перед этой ссылкой и
   * открывает новый блок списка. Сейчас в шапке подгрупп нет: блок «Работы»
   * снят 2026-11-01. Поле остаётся общим механизмом — если колонке снова
   * понадобится отдельный блок ссылок, пятой колонки для этого не потребуется.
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
      // голосовой администратор, клиентский поток, агенты) плюс бесплатный
      // AI Audience, а не «платформу».
      // Бейджи здесь — только статус: «Бета» у голосового AI и ничего у других,
      // потому что остальные офферы уже продаются (Client Flow переименован
      // из Lead Gen System, см. data/offers.ts).
      title: 'Малый бизнес',
      links: [
        // «AI Консьерж» — отдельный сайт продукта (/concierge), а не главная
        // студии: бренд mono. и продукт AI Concierge разделены.
        { label: 'AI Консьерж', href: '/concierge' },
        // «Голосовой AI» — отдельный продукт для B2B: продаётся, но помечен
        // «Бета», чтобы клиент не ждал зрелости консьержа.
        { label: 'Голосовой AI', href: '/voice', badge: 'Бета' },
        // «Клиентский поток» — бывший Lead Gen System, тот же оффер за
        // $1,000 setup + $100/mo. Переименован, чтобы убрать SaaS-жаргон;
        // продукт живой, поэтому бейджа нет. Лендинга ещё нет: /lead-gen
        // открывает заглушку с описанием оффера (lib/dev-pages.ts).
        { label: 'Клиентский поток', href: '/lead-gen' },
        // «Agents» — подпись совпадает с EN-колонкой: структура должна
        // читаться как одна сетка в обеих локалях, а не как перевод на месте.
        { label: 'Agents', href: '/agents' },
        // «AI Audience» — новый продукт: сегменты и портреты аудитории.
        // Бесплатный тариф для SMB, платные — в колонках среднего и крупного
        // бизнеса, поэтому продукт стоит во всех трёх колонках.
        { label: 'AI Audience', href: '/ai-audience' },
      ],
    },
    {
      // «Средний бизнес» — вторая колонка. Три продукта пока заглушки
      // «В разработке» (lib/dev-pages.ts → components/in-development.tsx):
      // ссылки ведут на настоящие страницы с CTA в /contact, а не в 404.
      // Бейдж «Скоро» говорит об этом ещё в меню, до клика. AI Audience
      // продаётся отдельно: платный тариф по запросу, но страница живая.
      title: 'Средний бизнес',
      links: [
        { label: 'Агентная система', href: '/mid-market/agentic-system', badge: 'Скоро' },
        { label: 'Customer AI Team', href: '/mid-market/customer-ai-team', badge: 'Скоро' },
        { label: 'Growth AI Team', href: '/mid-market/growth-ai-team', badge: 'Скоро' },
        { label: 'AI Audience', href: '/ai-audience' },
      ],
    },
    {
      // «Крупный бизнес» — третья колонка. Agent OS остаётся флагманом (у него
      // ещё и отдельный таб в шапке), Custom Architecture — high-ticket лендинг
      // /enterprise, A.R.G.U.S. — заглушка /enterprise/argus. Agent OS помечен
      // «Бета», A.R.G.U.S. — «Скоро»; data/offers.ts пока называет Agent OS
      // средним уровнем за $5,000: это расхождение осознанное, прайс и
      // лендинги не трогаем — офферную лестницу чиним отдельно. AI Audience
      // здесь продаётся как Enterprise-план по запросу.
      title: 'Крупный бизнес',
      links: [
        { label: 'Agent OS', href: '/agent-os', badge: 'Бета' },
        { label: 'Custom Architecture', href: '/enterprise' },
        { label: 'A.R.G.U.S.', href: '/enterprise/argus', badge: 'Скоро' },
        { label: 'AI Audience', href: '/ai-audience' },
      ],
    },
    {
      // «Компания» — кто мы и обязательные документы. Блок «Работы» снят
      // 2026-11-01: /audit, /design и /web остаются живыми страницами и
      // сохраняют индексацию, но глобальное меню на них больше не ссылается.
      // Подвал повторяет не весь набор, а колонки по размеру бизнеса:
      // /pricing, /agentic, демо, /partners и юридические страницы из меню
      // ушли и остались только в подвале.
      title: 'Компания',
      links: [
        { label: 'Обо мне', href: '/about' },
        // «Кейсы» — отдельная страница живых демо и продуктовых сценариев.
        { label: 'Кейсы', href: '/cases' },
        // Блог — редакционный раздел студии, а не витрина проектов.
        { label: 'Блог', href: '/blog' },
        { label: 'Контакты', href: '/contact' },
        { label: 'Политика', href: '/privacy' },
      ],
    },
  ],
  en: [
    {
      // Small business: the first business-size column. The size owns the
      // column and the products this segment buys live inside it. Badges are
      // product status only: "Beta" on Voice AI and nothing on the others,
      // because those offers are already sold (Client Flow is the renamed
      // Lead Gen System — see data/offers.ts). AI Audience is free for SMB;
      // the paid plans live in the mid-market and enterprise columns.
      title: 'Small business',
      links: [
        { label: 'AI Concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice', badge: 'Beta' },
        { label: 'Client Flow', href: '/en/lead-gen' },
        { label: 'Agents', href: '/en/agents' },
        { label: 'AI Audience', href: '/en/ai-audience' },
      ],
    },
    {
      // Mid-market products are placeholders for now (lib/dev-pages.ts): every
      // href opens a real "in development" page with a contact CTA instead of a
      // 404. The "Coming soon" badge says so before the click. AI Audience is
      // the exception: the page is live, the plan is scoped on request.
      title: 'Mid-market',
      links: [
        { label: 'Agentic System', href: '/en/mid-market/agentic-system', badge: 'Coming soon' },
        { label: 'Customer AI Team', href: '/en/mid-market/customer-ai-team', badge: 'Coming soon' },
        { label: 'Growth AI Team', href: '/en/mid-market/growth-ai-team', badge: 'Coming soon' },
        { label: 'AI Audience', href: '/en/ai-audience' },
      ],
    },
    {
      // Enterprise: Agent OS stays the flagship (and keeps its own header tab),
      // Custom Architecture is the EN twin of /enterprise, A.R.G.U.S. is the
      // /en/enterprise/argus placeholder. Agent OS is "Beta", A.R.G.U.S. is
      // "Coming soon"; Custom Architecture is live. AI Audience sells the
      // enterprise plan on request.
      title: 'Enterprise',
      links: [
        { label: 'Agent OS', href: '/en/agent-os', badge: 'Beta' },
        { label: 'Custom Architecture', href: '/en/enterprise' },
        { label: 'A.R.G.U.S.', href: '/en/enterprise/argus', badge: 'Coming soon' },
        { label: 'AI Audience', href: '/en/ai-audience' },
      ],
    },
    {
      // Company. The Work block is gone (2026-11-01): /en/web stays a live,
      // indexed page but the global menu no longer links to it.
      title: 'Company',
      links: [
        { label: 'About', href: '/en/about' },
        { label: 'Cases', href: '/en/cases' },
        { label: 'Blog', href: '/en/blog' },
        { label: 'Contact', href: '/en/contact' },
        { label: 'Privacy', href: '/en/privacy' },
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
    { label: 'AI Audience', href: '/ai-audience' },
  ],
  en: [
    { label: 'Concierge', href: '/en/concierge' },
    { label: 'Agents', href: '/en/agents' },
    { label: 'Agentic AI', href: '/en/agentic' },
    { label: 'Voice AI', href: '/en/voice' },
    { label: 'Pricing', href: '/en/pricing' },
    { label: 'Cases', href: '/en/cases' },
    { label: 'AI Audience', href: '/en/ai-audience' },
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
  // AI Audience — продуктовый лендинг: якоря ведут по его блокам, а «Тарифы» —
  // к единой лестнице Free / Mid-Market / Enterprise, а не на общий /pricing.
  aiAudience: {
    ru: [
      { label: 'Возможности', href: '#features' },
      { label: 'Как это работает', href: '#how' },
      { label: 'Тарифы', href: '#pricing' },
      { label: 'FAQ', href: '#faq' },
    ],
    en: [
      { label: 'Capabilities', href: '#features' },
      { label: 'How it works', href: '#how' },
      { label: 'Pricing', href: '#pricing' },
      { label: 'FAQ', href: '#faq' },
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

  // RU- и EN-двойники AI Audience делят один набор якорей: страница одна и та
  // же, меняется только словарь.
  if (
    path === '/ai-audience' ||
    path.startsWith('/ai-audience/') ||
    path === '/en/ai-audience' ||
    path.startsWith('/en/ai-audience/')
  ) {
    return SECTION_ANCHORS.aiAudience[locale];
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
 *  - /concierge, /ai-audience и их EN-двойники (продуктовые лендинги с бесплатным
 *    стартом) → /register;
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
    // AI Audience продаёт бесплатный старт SMB так же, как консьерж.
    if (path === '/en/ai-audience' || path.startsWith('/en/ai-audience/')) {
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

  // AI Audience — продукт с бесплатным тарифом для SMB: шапка ведёт в тот же
  // /register, что и hero-кнопка страницы.
  if (path === '/ai-audience' || path.startsWith('/ai-audience/')) {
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
