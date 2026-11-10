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
 *     колонки стоят продукты этого сегмента, и открывает колонку входное
 *     предложение сегмента (пивот 2026-11-05):
 *       – малый бизнес — «ИИ-аудит» (продукт AI Audience): бесплатный
 *         лид-магнит, с которого начинают; он же остаётся в подвале;
 *       – средний и крупный — «ИИ-консалтинг»: высокий чек, стратегия и
 *         внедрение, ведут на свой сегментный хаб (/for-mid-market,
 *         /for-enterprise). Там расписаны AX-внедрение, CRO-оптимизация,
 *         Agent OS и платформа сегмента. Аудит остаётся продуктом AI Audience,
 *         но в этих двух колонках его больше нет: лид-магнит бесплатен только
 *         для SMB, а среднему и крупному продаётся консалтинг.
 *     В SMB последней строкой идёт «Все решения» / "All solutions" — вход в
 *     /for-small-business. В среднем и крупном её нет: первую строку колонки
 *     уже занимает та же страница, и две подписи на один адрес читались бы
 *     как два разных продукта. Всё, что не поместилось
 *     в четыре колонки (/pricing, /ai-agents/clinics-hotels, демо, юридические страницы),
 *     живёт в подвале — там же, где раньше, и меню от этого не становится
 *     шестиколоночным. /partners — исключение: публичный лендинг партнёрской
 *     программы переехал из подвала в «Компанию» (2026-11-01), потому что
 *     партнёр — такой же канал продаж, как и прямой клиент, и вход к программе
 *     не должен жить ниже первого экрана. /audit, /design и /web сняты из меню
 *     2026-11-01, но остаются живыми страницами, на них по-прежнему ведут
 *     контентные ссылки.
 *  5. Бейдж в строке — статус продукта, а не размер бизнеса и не тариф:
 *     «Бета»/«Beta», «Скоро»/«Coming soon» и «Waitlist». Готовые продукты идут
 *     без бейджа. AI Audience — бесплатный для SMB и платный для остальных, но
 *     это тариф, а не статус, поэтому бейджа у продукта нет. «Скоро» снят с
 *     /ai-search: заглушки больше нет, там индексируемый лендинг AI Search
 *     (AEO), поэтому строка «AI-поиск» / "AI Search" тоже без бейджа. «Waitlist»
 *     появился вместе с Agent Marketplace (smoke test): каталога ещё нет,
 *     страница собирает email, поэтому «Бета» была бы неправдой. В русском меню
 *     бейдж оставлен английским намеренно: «Лист ожидания» заметно шире
 *     латинского «Waitlist» и обрезает подпись «Маркетплейс», а статус —
 *     термин, а не текст интерфейса: «Waitlist» и «Beta» стоят в русском меню
 *     как есть.
 *  6. Бар (barNav) — ровно четыре пункта: Магазин, Agent OS, Отрасли,
 *     Компания. Это не второе меню, а короткий путь к главному; полный набор
 *     остаётся в SiteMenu. Пятый пункт в баре означает, что шапка снова
 *     превращается в строку ссылок — добавляйте страницу в мега-меню.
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
// Общий адрес студии: подвал, мобильное меню, JSON-LD и юридические страницы.
// Адрес-заглушка на внешнем сервисе снят 2026-11-10 — домен теперь свой, и
// Reply-To транзакционных писем (EMAIL_REPLY_TO) ведёт сюда же, поэтому второй
// адрес в общем контуре заводить нельзя.
export const EMAIL = 'hello@getmono.site';
// Партнёрский контур — отдельный адрес: вопросы агентств и выплат не должны
// попадать в общий инбокс и смешиваться с поддержкой клиентов.
export const PARTNER_EMAIL = 'partner@getmono.site';
// WhatsApp — второй канал связи для клиентов без Telegram (номер тот же, что в
// data/site.json). Экспортируется рядом с TELEGRAM/EMAIL, чтобы подвал и формы
// не собирали контакт из разных мест.
export const WHATSAPP = 'https://wa.me/995501442150';

/* ------------------------------- пункты меню ------------------------------ */

const GROUPS: Record<'ru' | 'en', NavGroup[]> = {
  ru: [
    {
      // «Малый бизнес» — первая колонка нового меню. Раньше размер бизнеса жил
      // в «Решениях» одной строкой-входом на /for-small-business, а продукты — отдельной
      // колонкой «Продукты». Теперь размер — это колонка, и внутри неё стоят
      // продукты, которые сегмент покупает. SMB покупает готовое (консьерж,
      // голосовой администратор, AI-поиск, агенты) плюс бесплатный AI Audience,
      // а не «платформу».
      // Бейджи здесь — только статус страницы: «Бета» у голосового AI (продукт
      // продаётся, но ещё незрелый), «Waitlist» у Agent Marketplace (лендинг
      // есть, каталога ещё нет — smoke test собирает email). «Скоро» с SMB-строки
      // снят: /ai-search теперь настоящий лендинг AI Search (AEO), страница
      // индексируется и продукт продаётся. Остальные продукты готовы и идут без
      // бейджа. «ИИ-аудит» открывает колонку с 2026-11-05 один: в среднем и
      // крупном на его месте стоит «ИИ-консалтинг» — аудит там больше не
      // лид-магнит, а продукт AI Audience с платным тарифом по запросу.
      title: 'Малый бизнес',
      links: [
        // «ИИ-аудит» — подпись продукта AI Audience: сегменты и портреты
        // аудитории. Сам продукт и его страница по-прежнему называются
        // AI Audience (/ai-audience), в меню укорочена только подпись.
        // Бесплатный тариф для SMB: это и есть лид-магнит малого бизнеса,
        // поэтому строка осталась первой только здесь.
        { label: 'ИИ-аудит', href: '/ai-audience' },
        // «AI Консьерж» — отдельный сайт продукта (/concierge), а не главная
        // студии: бренд mono. и продукт AI Concierge разделены.
        { label: 'AI Консьерж', href: '/concierge' },
        // «Голосовой AI» — отдельный продукт для B2B: продаётся, но помечен
        // «Бета», чтобы клиент не ждал зрелости консьержа.
        { label: 'Голосовой AI', href: '/voice', badge: 'Бета' },
        // «AI-поиск» — видимость клиники в ответах ChatGPT, Perplexity, Gemini и
        // Google AI Overviews. Адрес /ai-search сохранён (бывший Lead Gen
        // System), но это полноценный индексируемый лендинг с тарифом
        // $1,000 setup + $500/мес (data/lead-gen.ts), поэтому бейджа нет.
        { label: 'AI-поиск', href: '/ai-search' },
        // «Разработка агентов» — русская подпись без английского термина:
        // раньше строка называлась «Agents» и дублировала EN-колонку слово
        // в слово. EN-колонка называет тот же продукт «Agent Development»,
        // поэтому сетка по-прежнему читается как одна в обеих локалях.
        { label: 'Разработка агентов', href: '/ai-agents' },
        // Agent Marketplace — витрина готовых агентов. Бейджа «Waitlist» больше
        // нет: каталог открыт, восемь товаров опубликованы, а лист ожидания
        // удалён со страницы. Отсутствие бейджа по правилу 5 значит «готово».
        // Каталог живёт на собственном маршруте /agents (раньше — на главной
        // под якорем #catalog), поэтому ссылка ведёт туда.
        { label: 'Магазин агентов', href: '/agents' },
        // «Все решения» — вход в сегментный хаб /for-small-business (бывший
        // /solutions). Строка осталась только здесь: в среднем и крупном
        // сегментах ту же роль играет первая строка «ИИ-консалтинг».
        { label: 'Все решения', href: '/for-small-business' },
      ],
    },
    {
      // «Средний бизнес» — вторая колонка. Пивот 2026-11-05: колонку
      // открывает «ИИ-консалтинг», а не «ИИ-аудит». Аудит — лид-магнит малого
      // бизнеса (бесплатный тариф AI Audience); среднему сегменту продаётся
      // высокий чек, стратегия и внедрение, поэтому первый вход ведёт на
      // сегментный хаб /for-mid-market: AX-внедрение, CRO-оптимизация, Agent OS.
      // Отдельной строки «Все решения» на тот же адрес больше нет — она
      // дублировала бы подпись и читалась бы как второй продукт.
      //
      // 2026-11-03: Agent OS переехал сюда из «Крупного бизнеса». Это не
      // перестановка ради симметрии, а приведение меню к офферной лестнице:
      // data/offers.ts давно продаёт Agent OS как средний уровень за $5,000, а
      // в лаконичном баре он стоит самостоятельным пунктом «Agent OS» — без
      // бейджа размера бизнеса. Меню было единственным местом, где продукт
      // числился Enterprise-оффером.
      //
      // Бывшая заглушка «Агентная система» (/mid-market/agentic-system) снята:
      // её 301-редирект на /agent-os объявлен в lib/agents-redirects.mjs, а
      // сама страница осталась meta-refresh заглушкой для статического экспорта
      // (GitHub Pages не умеет redirects). «Бета» у Agent OS — прежний статус:
      // продаётся, но позиционирование ещё уточняется.
      //
      // Обе нижние строки продаются: у каждой настоящий лендинг. «Движок
      // выручки» вышел 2026-11-04, «Омниканальный ИИ» — в тот же день
      // последним из реестра заглушек (lib/dev-pages.ts теперь пуст). Бейдж
      // «Бета» у обоих: продукт продаётся, но оффер новый; бейджу «Скоро»
      // больше не на чем стоять — все пункты меню ведут на настоящие страницы.
      title: 'Средний бизнес',
      links: [
        // «ИИ-консалтинг» — вход в сегментный хаб, а не продукт AI Audience:
        // на /for-mid-market расписаны AX-внедрение, CRO-оптимизация и Agent OS.
        { label: 'ИИ-консалтинг', href: '/for-mid-market' },
        // 2026-11-09: подпись «ОС Агентов» заменена на имя продукта
        // «Agent OS», как в лаконичном баре и EN-колонке. Это не перевод
        // строки, а отказ от кальки: в баре и в меню продукт называется
        // одинаково, и «тег» из старой шапки больше не всплывает.
        { label: 'Agent OS', href: '/agent-os', badge: 'Бета' },
        // 2026-11-04: «Омниканальный консьерж» → «Омниканальный ИИ». Подпись
        // короче на шесть знаков и влезает в колонку меню (~218 px на lg)
        // одной строкой. Имя продукта сменилось целиком, адрес — нет: тексты
        // лендинга живут в components/mid-market/omnichannel-copy.ts.
        { label: 'Омниканальный ИИ', href: '/omnichannel-ai', badge: 'Бета' },
        { label: 'Движок выручки', href: '/revenue-engine', badge: 'Бета' },
      ],
    },
    {
      // «Крупный бизнес» — третья колонка. Пивот 2026-11-05: как и в среднем
      // сегменте, колонку открывает «ИИ-консалтинг», а не «ИИ-аудит».
      // Enterprise-аудит по запросу уступил место консалтингу: стратегия ИИ,
      // архитектура и внедрение — это high-ticket, и вход в него живёт на
      // сегментном хабе /for-enterprise (Enterprise OS, Custom Architecture,
      // A.R.G.U.S. и услуги консалтинга). Строки «Все решения» здесь нет:
      // первая строка — уже он.
      //
      // 2026-11-03: «Agent OS» в этой колонке заменён на «Enterprise OS»
      // (/enterprise-os) — отдельный лендинг крупного сегмента с тремя
      // опорами: мульти-агентные сети, HITL и безопасность, выделенный SLA.
      // Agent OS больше не дублируется: он стоит в «Среднем бизнесе» и
      // сохраняет отдельный таб в шапке (components/site-header.tsx).
      //
      // «Кастомная архитектура» (Custom Architecture) — high-ticket лендинг
      // /enterprise, «Бета»: продукт продаётся, но позиционирование ещё
      // уточняется. A.R.G.U.S. — лендинг безопасности ИИ /enterprise/argus:
      // оффер новый, поэтому тоже «Бета».
      title: 'Крупный бизнес',
      links: [
        // «ИИ-консалтинг» — вход в /for-enterprise: стратегия ИИ, AX-внедрение
        // и контур крупного сегмента. Подпись в одно слово, как у среднего.
        { label: 'ИИ-консалтинг', href: '/for-enterprise' },
        { label: 'Корпоративная ОС', href: '/enterprise-os', badge: 'Бета' },
        { label: 'Кастомная архитектура', href: '/enterprise', badge: 'Бета' },
        { label: 'A.R.G.U.S.', href: '/enterprise/argus', badge: 'Бета' },
      ],
    },
    {
      // «Компания» — кто мы, партнёрская программа и обязательные документы.
      // «Партнёрам» стоит между «Контактами» и «Политикой»: сначала связь,
      // потом способ заработать с нами, потом юридический документ. Блок
      // «Работы» снят 2026-11-01: /audit, /design и /web остаются живыми
      // страницами и сохраняют индексацию, но глобальное меню на них больше
      // не ссылается. Подвал повторяет не весь набор, а колонки по размеру
      // бизнеса: /pricing, /ai-agents/clinics-hotels, демо и юридические страницы из меню ушли
      // и остались только в подвале.
      title: 'Компания',
      links: [
        { label: 'Обо мне', href: '/about' },
        // «Кейсы» — отдельная страница живых демо и продуктовых сценариев.
        { label: 'Кейсы', href: '/cases' },
        // Блог — редакционный раздел студии, а не витрина проектов.
        { label: 'Блог', href: '/blog' },
        { label: 'Контакты', href: '/contact' },
        // «Партнёрам» — партнёрская программа: условия, калькулятор дохода и
        // регистрация. Стоит после «Контактов» и до «Политики»: сначала связь,
        // потом заработок с нами, потом юридический документ.
        { label: 'Партнёрам', href: '/partners' },
        { label: 'Политика', href: '/privacy' },
      ],
    },
  ],
  en: [
    {
      // Small business: the first business-size column. The size owns the
      // column and the products this segment buys live inside it. AI Audit
      // (the AI Audience product) leads only this column: the audit is the free
      // lead magnet for SMB, while the paid mid-market and enterprise columns
      // now open with AI Consulting (pivot 2026-11-05). Badges are page status
      // only: "Beta" on Voice AI (selling, but not mature yet) and "Waitlist"
      // on Agent Marketplace. The "Coming soon" badge is gone from the SMB
      // column: /en/ai-search is now a real indexed AI Search (AEO) landing.
      title: 'Small business',
      links: [
        { label: 'AI Audit', href: '/en/ai-audience' },
        { label: 'AI Concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice', badge: 'Beta' },
        // "AI Search" is the EN twin of «AI-поиск»: a real AEO landing at
        // /en/ai-search (legacy route, new product). No badge: it is live.
        { label: 'AI Search', href: '/en/ai-search' },
        { label: 'Agent Development', href: '/en/ai-agents' },
        // Agent store: the catalogue is live with eight products and the
        // waitlist is gone, so there is no badge — by rule 5 that means "ready".
        // The catalogue itself lives at /en/agents (it used to be the
        // home-page #catalog anchor), so the link points at the page.
        { label: 'Agent store', href: '/en/agents' },
        // "All solutions" opens the segment hub /en/for-small-business (the
        // former /en/solutions). Only SMB keeps this row: in the other two
        // columns the first row already is the hub.
        { label: 'All solutions', href: '/en/for-small-business' },
      ],
    },
    {
      // Mid-market column. Pivot 2026-11-05: the column opens with AI
      // Consulting instead of AI Audit. The audit is the SMB lead magnet (the
      // free AI Audience tier); mid-market buys a high-ticket engagement —
      // strategy and implementation — so the first row opens the segment hub
      // /en/for-mid-market, which spells out AX implementation, CRO
      // optimisation and Agent OS. The former "All solutions" row pointed at
      // the same page and has been removed to avoid two labels for one URL.
      //
      // 2026-11-03: Agent OS moved here from Enterprise. The menu was the last
      // place that sold it as an enterprise offer, while data/offers.ts prices
      // it as the mid-market tier and the header tab is badged "Mid-market".
      // The retired "Agentic System" placeholder now 301s to /agent-os
      // (lib/agents-redirects.mjs) and stays only as a meta-refresh stub for
      // the static export. "Beta" is the status it already carried.
      //
      // Both lower rows are live products with real landings. Revenue Engine
      // graduated on 2026-11-04, and Omnichannel AI did the same later that
      // day (lib/dev-pages.ts is now empty). Both carry "Beta": selling, but a
      // new offer. There is no "Coming soon" left — every menu item opens a
      // real page.
      title: 'Mid-market',
      links: [
        { label: 'AI Consulting', href: '/en/for-mid-market' },
        { label: 'Agent OS', href: '/en/agent-os', badge: 'Beta' },
        // EN twin of «Омниканальный ИИ»: the shorter name keeps the label on
        // one line in the ~218 px column cell. Copy lives in
        // components/mid-market/omnichannel-copy.ts.
        { label: 'Omnichannel AI', href: '/en/omnichannel-ai', badge: 'Beta' },
        { label: 'Revenue Engine', href: '/en/revenue-engine', badge: 'Beta' },
      ],
    },
    {
      // Enterprise: pivot 2026-11-05 replaced the leading AI Audit with AI
      // Consulting, the high-ticket strategy-and-implementation offer. The
      // first row opens /en/for-enterprise, where the segment services and the
      // platform sit on one page (the "All solutions" row is gone for the same
      // reason as in Mid-market).
      //
      // 2026-11-03: "Agent OS" was replaced by "Enterprise OS"
      // (/enterprise-os) — the large-segment landing built on three pillars:
      // multi-agent networks, HITL & security, dedicated SLA. Agent OS is no
      // longer duplicated here; it sits in Mid-market and keeps its own header
      // tab. Custom Architecture is the /en/enterprise twin; it and Enterprise
      // OS are "Beta" — they sell, but positioning is still being settled.
      // A.R.G.U.S. is the /en/enterprise/argus security landing; the offer is
      // new, so "Beta".
      title: 'Enterprise',
      links: [
        { label: 'AI Consulting', href: '/en/for-enterprise' },
        { label: 'Enterprise OS', href: '/en/enterprise-os', badge: 'Beta' },
        { label: 'Custom Architecture', href: '/en/enterprise', badge: 'Beta' },
        { label: 'A.R.G.U.S.', href: '/en/enterprise/argus', badge: 'Beta' },
      ],
    },
    {
      // Company: who we are, the partner programme and the legal documents.
      // "Partners" mirrors the RU order — after Contact and before Privacy.
      // The Work block is gone (2026-11-01): /en/web stays a live, indexed page
      // but the global menu no longer links to it.
      title: 'Company',
      links: [
        { label: 'About', href: '/en/about' },
        { label: 'Cases', href: '/en/cases' },
        { label: 'Blog', href: '/en/blog' },
        { label: 'Contact', href: '/en/contact' },
        // Partner programme — the EN twin of «Партнёрам». The page lives at
        // /en/partners and is built from the shared PartnerLanding, so the EN
        // menu never falls back to the Russian /partners route.
        { label: 'Partners', href: '/en/partners' },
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

/* --------------------------------- отрасли -------------------------------- */

/**
 * «Отрасли» — отдельная полоса меню, а не пятая колонка.
 *
 * Раньше отраслевые пункты жили только в подвале и вели на демо-сайты
 * (/demo/dental-house и т.п.). Из-за этого клиент, которому нужен AI-сотрудник,
 * попадал на выставочный макет чужого бизнеса: демо отвечает на вопрос «как это
 * выглядит», а продаёт страница /for-dental. С 2026-11-05 это разные адреса.
 *
 * Почему полоса, а не колонка: четыре колонки меню — это размер бизнеса, и
 * пятая колонка сжала бы каждую до ~180 px (подписи с бейджами перестали бы
 * влезать). Полоса под колонками даёт отрасли отдельный вход, не ломая сетку.
 *
 * EN-подписи ведут на те же русские лендинги: английских копий у отраслевых
 * офферов пока нет, а уводить на /en/under-construction вместо оффера хуже.
 * Это та же оговорка, что и с демо-сайтами (см. `EN_DEMO_EXCEPTION` в тестах):
 * исключение узкое и сохраняется, пока не появятся EN-страницы.
 */
const INDUSTRY_LINKS: Record<'ru' | 'en', HeaderLink[]> = {
  ru: [
    { label: 'Для стоматологий', href: '/for-dental' },
    { label: 'Для отелей', href: '/for-hotels' },
    { label: 'Для юристов', href: '/for-legal' },
    // Agentic AI — кампанийный отраслевой лендинг. 2026-11-07 переехал сюда из
    // подвала: после чистки футера у страницы не осталось бы общего входа.
    { label: 'Agentic AI', href: '/ai-agents/clinics-hotels' },
    // Витрина остаётся в меню отдельной строкой: это песочница, а не оффер.
    { label: 'Демо-сайты', href: '/demo' },
  ],
  en: [
    { label: 'For dental clinics', href: '/for-dental' },
    { label: 'For hotels', href: '/for-hotels' },
    { label: 'For law firms', href: '/for-legal' },
    // Same RU landing: there is no EN copy of the Agentic AI campaign page yet.
    { label: 'Agentic AI', href: '/ai-agents/clinics-hotels' },
    { label: 'Demo sites', href: '/demo' },
  ],
};

export function industryLinks(lang: Lang): HeaderLink[] {
  return lang === 'en' ? INDUSTRY_LINKS.en : INDUSTRY_LINKS.ru;
}

/* ---------------------------- лаконичный бар ------------------------------ */

/**
 * Четыре пункта публичного бара: Магазин · Agent OS · Отрасли · Компания.
 *
 * Это не дубль мега-меню, а короткий путь к главному. Полный набор ссылок по
 * размеру бизнеса остаётся в SiteMenu (бургер): в баре четыре пункта — предел,
 * после которого шапка превращается в строку из десяти ссылок и перестаёт
 * быть Vercel-хромом.
 *
 * «Магазин» и «Agent OS» — прямые ссылки; у «Отраслей» и «Компании» есть
 * выпадающие списки, потому что это разделы, а не одна страница. Данные для
 * выпадашек — те же industryLinks и четвёртая колонка navGroups, поэтому
 * бар и мега-меню не разъезжаются.
 */
export type BarNavId = 'store' | 'agentOs' | 'industries' | 'company';

export interface BarNavItem {
  id: BarNavId;
  label: string;
  /** Прямая ссылка; у пункта с выпадашкой не задана. */
  href?: string;
  /** Ссылки выпадающего списка; у прямого пункта не заданы. */
  links?: HeaderLink[];
}

export function barNav(lang: Lang): BarNavItem[] {
  const copy = headerCopy(lang);
  const company = navGroups(lang)[3]?.links ?? [];

  return [
    {
      id: 'store',
      label: copy.marketplace,
      // Каталог — отдельная страница /agents, а не якорь на главной: раньше
      // «Магазин» вёл на /#catalog, и адрес каталога зависел от домашней секции.
      href: lang === 'en' ? '/en/agents' : '/agents',
    },
    {
      id: 'agentOs',
      label: copy.agentOs,
      href: lang === 'en' ? '/en/agent-os' : '/agent-os',
    },
    { id: 'industries', label: copy.industries, links: industryLinks(lang) },
    { id: 'company', label: copy.company, links: company },
  ];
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
    { label: 'Агенты', href: '/ai-agents' },
    { label: 'Agentic AI', href: '/ai-agents/clinics-hotels' },
    { label: 'Голосовой AI', href: '/voice' },
    { label: 'Цены', href: '/pricing' },
    { label: 'Кейсы', href: '/cases' },
    { label: 'ИИ-аудит', href: '/ai-audience' },
  ],
  en: [
    { label: 'Concierge', href: '/en/concierge' },
    { label: 'Agent Development', href: '/en/ai-agents' },
    { label: 'Agentic AI', href: '/en/ai-agents/clinics-hotels' },
    { label: 'Voice AI', href: '/en/voice' },
    { label: 'Pricing', href: '/en/pricing' },
    { label: 'Cases', href: '/en/cases' },
    { label: 'AI Audit', href: '/en/ai-audience' },
  ],
};

export function topLinks(lang: Lang): HeaderLink[] {
  return lang === 'en' ? TOP_LINKS.en : TOP_LINKS.ru;
}

/* ------------------------- контекстные ссылки раздела ---------------------- */

/**
 * Якоря лендингов (на них ссылаются «сразу к блоку»). На страницах кейсов
 * якоря получают абсолютный путь: /ai-agents/work/x + #work не существует.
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

  if (path === '/ai-agents' || path.startsWith('/ai-agents/') || path.startsWith('/en/ai-agents')) {
    // На странице кейса якоря живут на домашней странице раздела.
    const onCase = path.includes('/ai-agents/work/');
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
  /** Блок «не знаете, с чего начать» в меню на широком экране. */
  promoTitle: string;
  promoText: string;
  /** Заголовок полосы отраслевых лендингов в меню (lib/header-nav.ts → industryLinks). */
  industries: string;
  /**
   * Флагманский продукт в лаконичном баре. Никакого бейджа «Средний бизнес»:
   * размер бизнеса — тема мега-меню, а не приписка к ссылке. Подпись — именно
   * «Agent OS», как в английском меню: это имя продукта, а не русская калька.
   */
  agentOs: string;
  /**
   * Магазин готовых агентов — первый пункт лаконичного бара.
   *
   * Без микробейджа: магазин открыт, восемь товаров опубликованы. Пункт
   * остаётся в баре, потому что это единственный готовый (не проектный) продукт
   * студии; всё остальное живёт в мега-меню.
   */
  marketplace: string;
  /** «Компания» — выпадающий список страниц студии в баре. */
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
    cabinet: 'Кабинет',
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
    promoTitle: 'Не знаете, с чего начать?',
    promoText: 'Разберём задачу и скажем, что даст результат быстрее всего.',
    industries: 'Отрасли',
    agentOs: 'Agent OS',
    marketplace: 'Магазин',
    company: 'Компания',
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
    promoTitle: 'Not sure where to start?',
    promoText: 'Tell us the task — we will say what moves the needle fastest.',
    industries: 'Industries',
    agentOs: 'Agent OS',
    marketplace: 'Store',
    company: 'Company',
  },
};

export function headerCopy(lang: Lang): HeaderCopy {
  return lang === 'en' ? COPY.en : COPY.ru;
}
