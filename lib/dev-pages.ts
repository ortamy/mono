/**
 * Заглушки «В разработке»: продукты, у которых уже есть место в меню, но ещё
 * нет лендинга.
 *
 * Здесь остаётся один продукт среднего бизнеса — «Омниканальный ИИ» (EN:
 * Omnichannel AI). 2026-11-04 он переименован из «Омниканального консьержа»:
 * короткая подпись влезает в колонку меню одной строкой, а id
 * (`customer-ai-team`) и адрес страницы не менялись, чтобы не плодить редирект
 * ради названия. Второй продукт, «Движок выручки» (Revenue Engine), в тот же
 * день получил настоящий лендинг /mid-market/growth-ai-team и вышел из этого
 * реестра — его тексты теперь в components/mid-market/revenue-copy.ts.
 *
 * «Агентная система» из реестра вышла 2026-11-03: продукт получил
 * собственный лендинг /agent-os и имя Agent OS, а старый адрес
 * /mid-market/agentic-system стал 301-редиректом (lib/agents-redirects.mjs) и
 * meta-refresh заглушкой. «Клиентский поток» на /lead-gen вышел раньше: у него
 * появился настоящий индексируемый лендинг AI Search (AEO) — см.
 * data/lead-gen.ts и components/lead-gen/landing.tsx. A.R.G.U.S. тоже вышел: у
 * него теперь лендинг безопасности ИИ (components/argus/copy.ts). Статус
 * продукта («Бета» / «Скоро») живёт в lib/header-nav.ts, статус страницы — в
 * надзаголовке шаблона.
 *
 * Зачем отдельный реестр, а не тексты прямо в страницах:
 *
 *  1. Меню ссылается на оставшийся адрес (lib/header-nav.ts), а подвал —
 *     ни на него: у среднего сегмента там свои строки. Страницу рендерит
 *     один шаблон (components/in-development.tsx), название и описание лежат
 *     здесь, поэтому RU и EN копии не разъезжаются: пара живёт в одной записи.
 *  2. Когда продукт готов, заглушка заменяется настоящим лендингом, а запись
 *     удаляется из реестра: тест требует noindex от каждой записи, поэтому
 *     «лендинг + запись» одновременно невозможны. Тексты переезжают в словарь
 *     лендинга (components/argus/copy.ts, components/mid-market/revenue-copy.ts),
 *     адрес при этом не меняется.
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
export type DevPageId = 'customer-ai-team';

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
 * Продукт среднего бизнеса, которого ещё нет.
 *
 * Порядок записей не важен: меню задаёт порядок колонок, а страницы ищут
 * запись по id. Секция — часть продукта: «Средний бизнес» подписан в
 * надзаголовке иначе, чем SMB и Enterprise.
 */
export const DEV_PAGES: readonly DevPage[] = [
  {
    id: 'customer-ai-team',
    section: 'mid-market',
    ru: {
      title: 'Омниканальный ИИ',
      summary:
        'Команда агентов на весь клиентский путь: первый ответ, квалификация, бронирование и возврат клиента — без роста штата поддержки.',
      path: '/mid-market/customer-ai-team',
    },
    en: {
      title: 'Omnichannel AI',
      summary:
        'A team of agents across the whole customer journey: first reply, qualification, booking and win-back — without growing the support headcount.',
      path: '/en/mid-market/customer-ai-team',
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
