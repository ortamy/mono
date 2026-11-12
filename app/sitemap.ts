import type { MetadataRoute } from 'next';
import { AGENT_CASES } from '@/data/agent-cases';
import { DESIGN_CASES } from '@/data/design-cases';
import { getAllPosts } from '@/lib/blog';
import { listCatalog } from '@/lib/marketplace/catalog';
import { PUBLIC_DOC_SLUGS } from '@/lib/public-docs';
import { canonicalPageUrl } from '@/lib/site';

// См. комментарий в app/robots.ts: в статическом экспорте директива обязательна,
// иначе Next валит сборку. lastModified при force-static — это время сборки.
export const dynamic = 'force-static';

/**
 * Карта сайта. URL всегда канонические (Render), даже если сборка идёт на
 * GitHub Pages: зеркало закрыто в robots.txt и не должно попадать в индекс.
 *
 * Порядок записей: главная → /design → остальные точки входа → кейсы. На
 * индексацию порядок не влияет, но так файл читается сверху вниз: сначала
 * входы в сайт, потом отдельные проекты.
 *
 * Якоря вида /#cases в карту не включаем: фрагмент не уходит на сервер, все
 * такие URL для краулера неотличимы от корня и выглядят как дубли.
 *
 * Страницы кейсов (/ai-agents/work/* и /design/work/*) собираются из данных —
 * AGENT_CASES и DESIGN_CASES, — чтобы карта не расходилась с кодом при
 * добавлении нового кейса.
 *
 * /robots (пульт агентов) в карту НЕ входит намеренно: это внутренний дашборд,
 * а не страница для клиента. Он живёт по прямой ссылке, закрыт
 * `robots: noindex` в app/robots/page.tsx и не публикуется в навигации. В
 * app/robots.ts его тоже нет: правило `Disallow: /robots` зацепило бы по
 * префиксу сам robots.txt, и краулер перестал бы видеть всю карту сайта.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date();
  // Посты живут в Supabase: карта собирается на билде из БД (или из файлов,
  // если база недоступна) — см. getAllPosts() в lib/blog.ts.
  const [ruPosts, enPosts] = await Promise.all([getAllPosts('ru'), getAllPosts('en')]);

  /**
   * hreflang для двух версий блога. Это настоящие языковые варианты одной
   * страницы, поэтому обе записи объявляют друг друга и x-default (русская
   * версия — основная для Грузии).
   */
  const blogLanguages = {
    ru: canonicalPageUrl('/blog'),
    en: canonicalPageUrl('/en/blog'),
    'x-default': canonicalPageUrl('/blog'),
  };

  /**
   * Страницы, у которых есть настоящая английская копия под /en/.
   *
   * Обе версии объявляют друг друга через alternates.languages и x-default
   * (русская — основная для Грузии), а генерируются из одной таблицы: иначе при
   * добавлении перевода легко забыть вторую строку и получить страницу-сироту
   * без hreflang. Непереведённые разделы (/product, /stack, /audit, /design…)
   * в таблицу не входят — у них английской копии нет.
   *
   * /agents (каталог агентов) входит парой `/agents` ↔ `/en/agents`: это
   * самостоятельная e-commerce-страница с поиском, фильтрами и серверным
   * ItemList/Product JSON-LD, поэтому индексировать есть что. Старый
   * `/marketplace` в карту не входит — он отдаёт 301 на `/agents/`.
   */
  const TRANSLATED: Array<{
    ru: string;
    en: string;
    changeFrequency: 'weekly' | 'monthly' | 'yearly';
    priority: number;
  }> = [
    { ru: '/', en: '/en', changeFrequency: 'weekly', priority: 1 },
    // Каталог агентов переехал с главной на собственную страницу: пара
    // RU ↔ EN объявляет друг друга через hreflang, как и остальные пары.
    // Старого `/marketplace` в карте нет: он 301-редиректит на `/agents/`.
    { ru: '/agents', en: '/en/agents', changeFrequency: 'weekly', priority: 0.9 },
    // /industries — индекс отраслевых решений. Появился с новой шапкой
    // 2026-11-10 вместо снятого /solutions: пункт «Все отрасли» должен вести
    // на индексируемую страницу, а не на редирект-заглушку.
    { ru: '/industries', en: '/en/industries', changeFrequency: 'monthly', priority: 0.7 },
    { ru: '/concierge', en: '/en/concierge', changeFrequency: 'weekly', priority: 0.9 },
    { ru: '/pricing', en: '/en/pricing', changeFrequency: 'monthly', priority: 0.5 },
    { ru: '/ai-agents', en: '/en/ai-agents', changeFrequency: 'monthly', priority: 0.7 },
    { ru: '/voice', en: '/en/voice', changeFrequency: 'monthly', priority: 0.7 },
    { ru: '/cases', en: '/en/cases', changeFrequency: 'monthly', priority: 0.8 },
    { ru: '/ai-agents/clinics-hotels', en: '/en/ai-agents/clinics-hotels', changeFrequency: 'monthly', priority: 0.8 },
    // /agent-os — флагманский Enterprise-оффер: отдельная пара RU ↔ EN,
    // поэтому наследует hreflang из TRANSLATED, а не живёт одиночным URL.
    { ru: '/agent-os', en: '/en/agent-os', changeFrequency: 'monthly', priority: 0.9 },
    // /enterprise — high-ticket лендинг Agentic OS для CTO/COO: RU-версия на
    // /enterprise, EN-копия на /en/enterprise. Обе объявляют друг друга через
    // hreflang, иначе английская версия конкурировала бы с русской как дубль.
    { ru: '/enterprise', en: '/en/enterprise', changeFrequency: 'monthly', priority: 0.9 },
    // /enterprise-os — лендинг крупного сегмента (мульти-агентные сети, HITL и
    // безопасность, выделенный SLA). Пара RU ↔ EN, поэтому наследует hreflang
    // из этой таблицы: иначе английская копия выпала бы из пар и конкурировала
    // с русской как дубль. /agent-os при этом остаётся отдельной парой — это
    // средний сегмент, а не дубль Enterprise OS.
    { ru: '/enterprise-os', en: '/en/enterprise-os', changeFrequency: 'monthly', priority: 0.9 },
    // A.R.G.U.S. — лендинг безопасности ИИ внутри /enterprise: платный оффер,
    // поэтому пара индексируется вместе с enterprise-страницами.
    { ru: '/enterprise/argus', en: '/en/enterprise/argus', changeFrequency: 'monthly', priority: 0.8 },
    // Сегментные хабы (2026-11-05). Единый /solutions разделён по размеру
    // бизнеса: у каждого сегмента свой индексируемый хаб, и он же — вход в
    // колонку меню. Все три пары RU ↔ EN наследуют hreflang из этой таблицы.
    // Прежние /system и /product в карту не входят: они стали 301 на
    // /for-small-business, а их заглушки помечены noindex.
    { ru: '/for-small-business', en: '/en/for-small-business', changeFrequency: 'monthly', priority: 0.9 },
    { ru: '/for-mid-market', en: '/en/for-mid-market', changeFrequency: 'monthly', priority: 0.9 },
    { ru: '/for-enterprise', en: '/en/for-enterprise', changeFrequency: 'monthly', priority: 0.9 },
    // AI Audience — новый продукт с бесплатным тарифом для SMB и платными
    // планами. Пара RU ↔ EN, поэтому обе версии должны объявлять друг друга
    // через hreflang, иначе английская копия конкурировала бы с русской.
    { ru: '/ai-audience', en: '/en/ai-audience', changeFrequency: 'monthly', priority: 0.8 },
    // /ai-search — AI-поиск (AEO) для стоматологий: настоящий индексируемый
    // продуктовый лендинг, а не заглушка. Пара RU ↔ EN объявляет друг друга
    // через hreflang, иначе английская копия конкурировала бы с русской.
    { ru: '/ai-search', en: '/en/ai-search', changeFrequency: 'monthly', priority: 0.9 },
    // /revenue-engine — «Движок выручки» (Revenue Engine): ИИ-команда
    // квалификации, фоллоу-апа и записи встреч. 2026-11-04 страница вышла из
    // реестра заглушек (lib/dev-pages.ts), поэтому она индексируется и входит в
    // карту парой RU ↔ EN, как /agent-os и /enterprise-os: иначе английская
    // копия конкурировала бы с русской как дубль.
    { ru: '/revenue-engine', en: '/en/revenue-engine', changeFrequency: 'monthly', priority: 0.9 },
    // /omnichannel-ai — «Омниканальный ИИ» (Omnichannel AI): один
    // inbox для WhatsApp, Telegram и сайта, ответ за 3 секунды и передача
    // горячих лидов в CRM. 2026-11-04 страница вышла из реестра заглушек
    // (lib/dev-pages.ts) последней — реестр теперь пуст. Как и Revenue Engine,
    // она индексируется и входит в карту парой RU ↔ EN: иначе английская копия
    // конкурировала бы с русской как дубль.
    { ru: '/omnichannel-ai', en: '/en/omnichannel-ai', changeFrequency: 'monthly', priority: 0.9 },
    { ru: '/web', en: '/en/web', changeFrequency: 'monthly', priority: 0.7 },
    // /partners — партнёрская программа: три high-ticket уровня (Client Flow,
    // Agent OS, Custom Architecture). Пара RU ↔ EN: английская копия
    // app/en/partners появилась вместе с новой сеткой, и без hreflang обе
    // версии конкурировали бы в индексе как дубли. Кабинет /partners/dashboard
    // и вход /partners/login закрыты noindex и остаются вне карты.
    { ru: '/partners', en: '/en/partners', changeFrequency: 'monthly', priority: 0.6 },
    { ru: '/about', en: '/en/about', changeFrequency: 'monthly', priority: 0.5 },
    { ru: '/contact', en: '/en/contact', changeFrequency: 'monthly', priority: 0.5 },
    { ru: '/privacy', en: '/en/privacy', changeFrequency: 'yearly', priority: 0.3 },
    // Английские условия использования — полноценная копия /terms, а не
    // заглушка: обе версии объявляют друг друга через hreflang.
    { ru: '/terms', en: '/en/terms', changeFrequency: 'yearly', priority: 0.3 },
  ];

  const translatedEntries: MetadataRoute.Sitemap = TRANSLATED.flatMap(({ ru, en, changeFrequency, priority }) => {
    const languages = {
      ru: canonicalPageUrl(ru),
      en: canonicalPageUrl(en),
      'x-default': canonicalPageUrl(ru),
    };
    return [
      { url: canonicalPageUrl(ru), lastModified, changeFrequency, priority, alternates: { languages } },
      { url: canonicalPageUrl(en), lastModified, changeFrequency, priority, alternates: { languages } },
    ];
  });

  /**
   * Детальные страницы SKU (Шаг 5). Только live-товары: `listCatalog()` по
   * умолчанию отсекает draft/архив, поэтому в карту не попадут несуществующие
   * URL. Связки и агенты идут парами RU ↔ EN с общим x-default.
   */
  const marketplaceProducts = await listCatalog().catch(() => []);
  const marketplaceEntries: MetadataRoute.Sitemap = marketplaceProducts
    .filter((item) => item.kind === 'agent' || item.kind === 'bundle')
    .flatMap((item) => {
      const ruPath =
        item.kind === 'bundle' ? `/bundles/${item.slug}` : `/agents/${item.slug}`;
      const enPath =
        item.kind === 'bundle' ? `/en/bundles/${item.slug}` : `/en/agents/${item.slug}`;
      const languages = {
        ru: canonicalPageUrl(ruPath),
        en: canonicalPageUrl(enPath),
        'x-default': canonicalPageUrl(ruPath),
      };
      return [
        {
          url: canonicalPageUrl(ruPath),
          lastModified,
          changeFrequency: 'weekly',
          priority: item.featured ? 0.8 : 0.7,
          alternates: { languages },
        },
        {
          url: canonicalPageUrl(enPath),
          lastModified,
          changeFrequency: 'weekly',
          priority: item.featured ? 0.7 : 0.6,
          alternates: { languages },
        },
      ];
    });

  return [
    // Пары RU ↔ EN: главная, продукт, тарифы, услуги, право и контакты.
    // Стоят первыми — это точки входа, а не отдельные проекты.
    ...translatedEntries,
    // Агенты и связки: коммерческие входы, поэтому сразу после статических пар.
    ...marketplaceEntries,
    // /product больше не самостоятельный вход: лендинг студии слился с хабом
    // решений (/for-small-business), а старый адрес отдаёт 301. Записи в карте нет —
    // заглушка закрыта noindex и индексировать её нечего.
    // KA-заглушки (/ka/audit, /ka/web, /ka/about, /ka/privacy) больше не в карте:
    // это тонкие страницы без перевода, они закрыты noindex в своих page.tsx.
    // /demo — витрина живых демо: индексируем хаб, сами демо-сайты остаются noindex.
    { url: canonicalPageUrl('/demo'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    // Отраслевые коммерческие лендинги (2026-11-05): продают AI-сотрудника
    // стоматологии, юристам и отелям. Это отдельные входы, а не демо, поэтому
    // приоритет выше витрины. Английских копий пока нет — записи одиночные,
    // hreflang на несуществующие /en/* URL не выдумываем.
    { url: canonicalPageUrl('/for-dental'), lastModified, changeFrequency: 'monthly', priority: 0.9 },
    { url: canonicalPageUrl('/for-legal'), lastModified, changeFrequency: 'monthly', priority: 0.9 },
    { url: canonicalPageUrl('/for-hotels'), lastModified, changeFrequency: 'monthly', priority: 0.9 },
    // /audit — лид-магнит с формой, поэтому приоритет выше остальных разделов:
    // это второй по важности вход на сайт после главной.
    { url: canonicalPageUrl('/audit'), lastModified, changeFrequency: 'monthly', priority: 0.8 },
    // /design — витрина портфолио. Решение от 10.10.2026: страница публична.
    // В навигации её по-прежнему нет (клиентам уходит прямая ссылка), но URL
    // есть в карте и в canonical самой страницы, запрета индексации нет —
    // см. app/design/layout.tsx.
    { url: canonicalPageUrl('/design'), lastModified, changeFrequency: 'monthly', priority: 0.8 },
    { url: canonicalPageUrl('/ai-agents/pipeline'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    // /stack — справочник по стеку сборки агентов: на него ссылается блок
    // «Стек» на /ai-agents, поэтому страница индексируется вместе с услугой.
    { url: canonicalPageUrl('/stack'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/developer/'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    // Публичная документация: индекс раздела и документы из белого списка
    // (lib/public-docs.ts). Страницы собираются на сборке, поэтому записи
    // всегда совпадают с тем, что реально открывается. hreflang не задаём:
    // перевода у раздела пока нет, выдумывать /en/docs нельзя.
    { url: canonicalPageUrl('/docs'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    ...PUBLIC_DOC_SLUGS.map(
      (slug): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/docs/${slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
    // /voice — лендинг голосового AI-администратора для B2B. Стоит в главном
    // меню и в подвале (RU и EN), поэтому объявлен парой RU ↔ EN в TRANSLATED
    // выше, а не отдельной записью: иначе обе версии выпали бы из hreflang.
    // /partners объявлен парой RU ↔ EN в TRANSLATED выше: иначе английская
    // копия выпала бы из hreflang. Кабинет /partners/dashboard и вход
    // /partners/login по-прежнему закрыты noindex и в карту не входят.
    // /terms и /en/terms объявлены парой в TRANSLATED выше: иначе английская
    // версия выпала бы из hreflang и конкурировала с русской как дубль.
    // Страницы кейсов AI-агентов (/ai-agents/work/*): решение от 10.10.2026 —
    // кейсы индексируем. Приоритет ниже самого раздела /ai-agents: это отдельные
    // проекты, а не точки входа. Список берётся из AGENT_CASES, чтобы новый
    // кейс не пришлось вписывать в карту руками дважды.
    ...AGENT_CASES.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/ai-agents/work/${item.slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
    ...AGENT_CASES.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/en/ai-agents/work/${item.slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
    // Грузинские страницы кейсов агентов больше не в карте: /ka/ai-agents стал
    // честной заглушкой «перевода нет» (noindex), а не грузинской копией.
    // Английские и русские кейсы остаются.
    // Страницы кейсов портфолио (/design/work/*): идут сразу после агентских,
    // чтобы в файле все кейсы стояли вместе. Хаб /design индексируется с той же
    // даты, поэтому асимметрии «кейсы внутри, хаб снаружи» больше нет.
    ...DESIGN_CASES.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/design/work/${item.slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
    // Статьи обоих языков. alternates.languages объявляет язык конкретного URL:
    // у статей нет парных переводов (английские пишутся под свой рынок, а не
    // переводятся с русского), поэтому связывать пост с постом было бы ложью.
    // Языковые пары объявлены на уровне двух хабов блога — см. blogLanguages.
    ...ruPosts.map(
      (post): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/blog/${post.slug}`),
        lastModified: new Date(post.updated ?? post.date),
        changeFrequency: 'monthly',
        priority: 0.6,
        alternates: { languages: { ru: canonicalPageUrl(`/blog/${post.slug}`) } },
      }),
    ),
    ...enPosts.map(
      (post): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/en/blog/${post.slug}`),
        lastModified: new Date(post.updated ?? post.date),
        changeFrequency: 'monthly',
        priority: 0.6,
        alternates: { languages: { en: canonicalPageUrl(`/en/blog/${post.slug}`) } },
      }),
    ),
    {
      url: canonicalPageUrl('/blog'),
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.7,
      alternates: { languages: blogLanguages },
    },
    {
      url: canonicalPageUrl('/en/blog'),
      lastModified,
      changeFrequency: 'weekly',
      priority: 0.7,
      alternates: { languages: blogLanguages },
    },
  ];
}
