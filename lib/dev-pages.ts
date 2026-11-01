/**
 * Заглушки «В разработке»: продукты, у которых уже есть место в меню, но ещё
 * нет лендинга.
 *
 * Здесь лежат и пять новых продуктов (средний и крупный бизнес), и
 * «Клиентский поток» — живой оффер SMB, у которого пока нет собственного
 * лендинга: страница честно описывает оффер и цену, а не притворяется
 * лендингом. Статус продукта («Бета» / «Скоро») живёт в lib/header-nav.ts,
 * статус страницы — в надзаголовке шаблона.
 *
 * Зачем отдельный реестр, а не тексты прямо в страницах:
 *
 *  1. Меню ссылается на все пять адресов (lib/header-nav.ts), а подвал — на
 *     четыре продуктовые заглушки среднего и крупного бизнеса. Страницы
 *     рендерит один шаблон (components/in-development.tsx), названия и
 *     описания лежат здесь, поэтому RU и EN копии не разъезжаются: пара живёт
 *     в одной записи.
 *  2. Когда продукт готов, заглушка заменяется настоящим лендингом, а запись
 *     остаётся источником заголовка и описания — менять адрес в трёх местах не
 *     придётся.
 *  3. tests/site-header.test.mts читает этот реестр и проверяет, что у каждого
 *     пункта меню есть файл страницы, страница закрыта noindex и не попала в
 *     sitemap. Так «пункт есть — страницы нет» падает в тесте, а не в проде.
 *
 * Правило правки: адрес (`path`) меняется здесь и в lib/header-nav.ts /
 * lib/sections.ts / lib/locale.ts одновременно — тест на разрешение ссылок
 * ловит расхождение. Тексты — только здесь, в разметке их нет.
 */

/** Языки заглушек: у каждой пары есть RU-страница и её EN-двойник. */
export type DevPageLang = 'ru' | 'en';

/** Идентификатор продукта: он же ключ поиска в реестре. */
export type DevPageId = 'lead-gen' | 'agentic-system' | 'customer-ai-team' | 'growth-ai-team' | 'argus';

/**
 * Колонка меню, которая продаёт продукт. Нужна шаблону для надзаголовка
 * («/ Средний бизнес — В РАЗРАБОТКЕ») и для возврата в свой раздел.
 */
export type DevPageSection = 'smb' | 'mid-market' | 'enterprise';

/** Текст одной языковой версии страницы. */
export interface DevPageCopy {
  /** Название продукта: h1 заглушки и ярлык пункта меню. */
  title: string;
  /** Что это за продукт — один абзац под заголовком. */
  summary: string;
  /** Путь страницы без хвостового слэша: он же href в меню и подвале. */
  path: string;
}

export interface DevPage {
  id: DevPageId;
  section: DevPageSection;
  ru: DevPageCopy;
  en: DevPageCopy;
}

/**
 * Пять продуктов: «Клиентский поток» — живой SMB-оффер без лендинга, остальные
 * четыре ещё не собраны.
 *
 * Порядок записей не важен: меню задаёт порядок колонок, а страницы ищут
 * запись по id. Секция — часть продукта: «Малый бизнес», «Средний бизнес» и
 * «Крупный бизнес» по-разному подписаны в надзаголовке.
 */
export const DEV_PAGES: readonly DevPage[] = [
  {
    // Единственная запись с живым оффером: Lead Gen System переименован в
    // «Клиентский поток» / Client Flow (убрали SaaS-жаргон), цена и состав не
    // менялись. В меню стоит бейдж «Скоро»/«Coming soon»: сам продукт
    // продаётся, а бейдж говорит о странице — отдельного лендинга ещё нет,
    // поэтому /lead-gen держит текст оффера в одном месте с меню.
    id: 'lead-gen',
    section: 'smb',
    ru: {
      title: 'Клиентский поток',
      summary:
        'Работает сейчас: сайт под ключ, AI-консьерж и заявки в Telegram — $1,000 setup + $100/мес. Собираем отдельный лендинг с деталями оффера.',
      path: '/lead-gen',
    },
    en: {
      title: 'Client Flow',
      summary:
        'Live today: a turnkey website, AI concierge and Telegram leads — $1,000 setup + $100/mo. A dedicated landing page is in progress.',
      path: '/en/lead-gen',
    },
  },
  {
    id: 'agentic-system',
    section: 'mid-market',
    ru: {
      title: 'Агентная система',
      summary:
        'Собираем из агентов одну операционную систему: продажи, поддержка и внутренние процессы работают в общем контуре с контролем действий и отчётностью.',
      path: '/mid-market/agentic-system',
    },
    en: {
      title: 'Agentic System',
      summary:
        'We combine agents into one operating system: sales, support and internal workflows share a single loop with action control and reporting.',
      path: '/en/mid-market/agentic-system',
    },
  },
  {
    id: 'customer-ai-team',
    section: 'mid-market',
    ru: {
      title: 'Customer AI Team',
      summary:
        'Команда агентов на весь клиентский путь: первый ответ, квалификация, бронирование и возврат клиента — без роста штата поддержки.',
      path: '/mid-market/customer-ai-team',
    },
    en: {
      title: 'Customer AI Team',
      summary:
        'A team of agents across the whole customer journey: first reply, qualification, booking and win-back — without growing the support headcount.',
      path: '/en/mid-market/customer-ai-team',
    },
  },
  {
    id: 'growth-ai-team',
    section: 'mid-market',
    ru: {
      title: 'Growth AI Team',
      summary:
        'Агенты для роста: гипотезы, контент, кампании и аналитика воронки — с ежедневным отчётом о том, что сработало.',
      path: '/mid-market/growth-ai-team',
    },
    en: {
      title: 'Growth AI Team',
      summary:
        'Growth agents for hypotheses, content, campaigns and funnel analytics — with a daily report on what actually worked.',
      path: '/en/mid-market/growth-ai-team',
    },
  },
  {
    id: 'argus',
    section: 'enterprise',
    ru: {
      title: 'A.R.G.U.S.',
      // Формулировка согласована с заказчиком дословно — не переписывать.
      summary: 'Автономная система безопасности уровня Agent OS для крупного бизнеса.',
      path: '/enterprise/argus',
    },
    en: {
      title: 'A.R.G.U.S.',
      summary: 'Enterprise-grade autonomous security system for Agent OS.',
      path: '/en/enterprise/argus',
    },
  },
];

/** Реестр по id: страница ищет свою запись, а не порядковый номер в массиве. */
const BY_ID = new Map<DevPageId, DevPage>(DEV_PAGES.map((page) => [page.id, page]));

/**
 * Запись реестра по id. Бросает на неизвестном id: страница, которой нет в
 * реестре, — ошибка сборки, а не повод отрендерить пустой заголовок.
 */
export function devPage(id: DevPageId): DevPage {
  const page = BY_ID.get(id);
  if (!page) throw new Error(`Unknown dev page: ${id}`);
  return page;
}
