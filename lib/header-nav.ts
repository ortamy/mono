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
   * открывает новый блок списка. Нужен, чтобы одна колонка «Решения» держала
   * два блока (по размеру бизнеса и все продукты) без четвёртой колонки:
   * в сетке меню ровно три колонки плюс карточка профиля.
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
      // Колонка ведёт по размеру бизнеса, а не по названиям продуктов: SMB
      // не знает, чем «Консьерж» отличается от «Agent OS», но знает свой
      // размер. Три размера — это три уровня офферной лестницы из
      // data/offers.ts, поэтому адреса повторяют её: SMB → /solutions (хаб,
      // где SMB-оффер стоит первым; /system больше не лендинг, а редирект),
      // Mid-Market → /agent-os, Enterprise → /enterprise.
      title: 'Решения',
      links: [
        { subgroup: 'По размеру бизнеса', label: 'Малый бизнес', href: '/solutions', badge: 'SMB' },
        // Agent OS — средний сегмент, а не «Enterprise»: так он подписан на
        // хабе решений и в офферной лестнице. Выделен как популярный уровень.
        { label: 'Средний бизнес', href: '/agent-os', badge: 'MID', featured: true },
        // /enterprise — отдельный high-ticket лендинг. Пара RU ↔ EN:
        // русская версия на /enterprise, английская на /en/enterprise.
        { label: 'Крупный бизнес', href: '/enterprise', badge: 'ENT' },
        // Второй блок: прежние продуктовые входы. Не прячем их в «Ещё»:
        // это живые страницы из карты сайта, и меню — их главный внутренний
        // вход. Отдельной четвёртой колонкой не выносим: в сетке меню три
        // колонки плюс карточка профиля, четвёртая группа сдвинула бы её.
        { subgroup: 'Все продукты', label: 'Консьерж', href: '/concierge' },
        { label: 'Агенты', href: '/agents' },
        // /agentic — кампанийный лендинг Agentic AI. RU-версия каноническая,
        // английская живёт под /en/agentic. Ярлык «AI Агенты» занят /agents.
        { label: 'Agentic AI', href: '/agentic' },
        // «Голосовой AI» — отдельный продукт для B2B. Раньше /voice жил вне
        // меню (тест спроса), теперь решение принято: страница публичная и
        // стоит в меню рядом с остальными продуктовыми входами.
        { label: 'Голосовой AI', href: '/voice' },
        // Цены — главный коммерческий вопрос; страница /pricing существовала,
        // но жила только за ссылкой с /concierge. Теперь она в меню и подвале.
        { label: 'Цены', href: '/pricing' },
      ],
    },
    {
      title: 'Работы',
      links: [
        // «Кейсы» — отдельная страница живых демо и продуктовых сценариев.
        { label: 'Кейсы', href: '/cases' },
        // «Дизайн» — бывшее «Портфолио»: раздел /design остаётся, меняется
        // только подпись, чтобы пункт читался как направление, а не как архив.
        { label: 'Дизайн', href: '/design' },
        // «AI Development» — бывший «Web»: подпись отражает суть направления,
        // адрес /web не меняется, чтобы не ломать внешние ссылки.
        { label: 'AI Development', href: '/web' },
      ],
    },
    {
      title: 'Студия',
      links: [
        // Ссылки «Решения» → /solutions здесь больше нет: так называется вся
        // первая колонка, и сам хаб теперь вход «Малый бизнес». Два одинаковых
        // слова и два одинаковых адреса в одном меню только путали.
        { label: 'Аудит', href: '/audit' },
        { label: 'Обо мне', href: '/about' },
        { label: 'Контакты', href: '/contact' },
        // Блог переехал из «Работ» в «Студию»: это редакционный раздел студии,
        // а не витрина проектов.
        { label: 'Блог', href: '/blog' },
      ],
    },
  ],
  en: [
    {
      // Английское меню ведёт только на реально существующие EN-страницы:
      // ссылка на русский раздел ломает обещание языка (клиент с запада
      // попадает в текст, которого не понимает). Вместо RU-пунктов (/stack,
      // /design, /product, /audit) здесь их EN-аналоги или ближайшая
      // существующая EN-страница.
      title: 'Solutions',
      links: [
        // EN-зеркало RU-колонки: размер бизнеса → офферная лестница
        // (data/offers.ts). Адреса только /en/*: английское меню не уводит в
        // русский текст ни одним пунктом.
        { subgroup: 'By business size', label: 'Small business', href: '/en/solutions', badge: 'SMB' },
        // /en/agent-os is the Agent OS pilot, the mid-market tier; the badge
        // names the size, not the product: the product name is on the landing.
        { label: 'Mid-market', href: '/en/agent-os', badge: 'MID', featured: true },
        // /en/enterprise is the EN twin of the high-ticket landing; the English
        // menu stays all-English, same as the rest of this column.
        { label: 'Enterprise', href: '/en/enterprise', badge: 'ENT' },
        // Second block: the product entries that were here before. Kept rather
        // than hidden: these pages are in the sitemap and the menu is their
        // main internal link. A fourth column is not an option — the menu grid
        // is three columns plus the account card.
        { subgroup: 'All products', label: 'Concierge', href: '/en/concierge' },
        { label: 'Agents', href: '/en/agents' },
        // Английская копия /agentic живёт под /en/agentic — EN-меню остаётся
        // только на английском контенте.
        { label: 'Agentic AI', href: '/en/agentic' },
        // Английская копия /voice — app/en/voice/page.tsx. Пункт меню не может
        // вести в русский текст: см. правило «EN-меню только под /en/».
        { label: 'Voice AI', href: '/en/voice' },
        // Pricing — та же коммерческая точка, что и «Цены» в RU-меню.
        { label: 'Pricing', href: '/en/pricing' },
      ],
    },
    {
      title: 'Work',
      links: [
        // «AI Development» — бывший «Web»: переименование одинаково с RU.
        { label: 'AI Development', href: '/en/web' },
        // Кейсы — отдельная страница живых демо; EN-версия под /en/cases.
        { label: 'Cases', href: '/en/cases' },
      ],
    },
    {
      title: 'Studio',
      links: [
        // «Solutions» link removed: it is the name of the first column now, and
        // the solutions hub is the "Small business" entry there. Two identical
        // words and two identical URLs in one menu only confused the reader.
        { label: 'About', href: '/en/about' },
        { label: 'Contact', href: '/en/contact' },
        { label: 'Privacy', href: '/en/privacy' },
        // Home убран: логотип уже ведёт на /en/, дублировать пункт незачем.
        // Pricing добавлен выше, в Product — туда же, где он стоит в RU-меню.
        // Блог переехал из «Work» в «Studio» — то же изменение, что в RU-меню.
        { label: 'Blog', href: '/en/blog' },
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
