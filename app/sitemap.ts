import type { MetadataRoute } from 'next';
import { AGENT_CASES } from '@/data/agent-cases';
import { DESIGN_CASES } from '@/data/design-cases';
import { getAllPosts } from '@/lib/blog';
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
 * Страницы кейсов (/agents/work/* и /design/work/*) собираются из данных —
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

  return [
    { url: canonicalPageUrl('/'), lastModified, changeFrequency: 'weekly', priority: 1 },
    // /concierge — сайт продукта AI Concierge Widget, отделённый от бренда
    // студии. Стоит сразу после главной: после разделения это вторая точка
    // входа, и свой canonical страница объявляет сама (buildMetadata, path).
    { url: canonicalPageUrl('/concierge'), lastModified, changeFrequency: 'weekly', priority: 0.9 },
    // /pricing — публичный прайс подписки, куда ведёт кнопка «Все тарифы» с
    // лендинга продукта. Без записи в карте страница оставалась сиротой.
    { url: canonicalPageUrl('/pricing'), lastModified, changeFrequency: 'monthly', priority: 0.5 },
    // /product — лендинг студии (сайты и ИИ-агенты под ключ): он не стал
    // главной после разделения, но остаётся самостоятельным входом в услуги.
    { url: canonicalPageUrl('/product'), lastModified, changeFrequency: 'monthly', priority: 0.9 },
    { url: canonicalPageUrl('/ka'), lastModified, changeFrequency: 'weekly', priority: 1 },
    { url: canonicalPageUrl('/ka/audit'), lastModified, changeFrequency: 'monthly', priority: 0.8 },
    { url: canonicalPageUrl('/ka/agents'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/ka/web'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/ka/mono'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/ka/brand'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    { url: canonicalPageUrl('/ka/about'), lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: canonicalPageUrl('/ka/contact'), lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: canonicalPageUrl('/ka/privacy'), lastModified, changeFrequency: 'yearly', priority: 0.3 },
    // /audit — лид-магнит с формой, поэтому приоритет выше остальных разделов:
    // это второй по важности вход на сайт после главной.
    { url: canonicalPageUrl('/audit'), lastModified, changeFrequency: 'monthly', priority: 0.8 },
    // /design — витрина портфолио. Решение от 10.10.2026: страница публична.
    // В навигации её по-прежнему нет (клиентам уходит прямая ссылка), но URL
    // есть в карте и в canonical самой страницы, запрета индексации нет —
    // см. app/design/layout.tsx.
    { url: canonicalPageUrl('/design'), lastModified, changeFrequency: 'monthly', priority: 0.8 },
    // /agents — услуга по сборке AI-агентов: самостоятельный вход в портфолио.
    { url: canonicalPageUrl('/agents'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/en/agents'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/agents/pipeline'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    // /stack — справочник по стеку сборки агентов: на него ссылается блок
    // «Стек» на /agents, поэтому страница индексируется вместе с услугой.
    { url: canonicalPageUrl('/stack'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/developer/'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    // /voice — тест спроса на голосового AI-администратора для клиник.
    // Страница доступна по прямой ссылке и индексируется, но в главном меню её
    // нет: пока собираем заявки, а не ведём на неё весь трафик.
    { url: canonicalPageUrl('/voice'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    // /partners — партнёрская программа: публичный лендинг с условиями и формой.
    // Кабинет /partners/dashboard и вход /partners/login закрыты noindex и в
    // карту не входят.
    { url: canonicalPageUrl('/partners'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    { url: canonicalPageUrl('/web'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/mono'), lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: canonicalPageUrl('/brand'), lastModified, changeFrequency: 'monthly', priority: 0.6 },
    { url: canonicalPageUrl('/about'), lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: canonicalPageUrl('/contact'), lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: canonicalPageUrl('/privacy'), lastModified, changeFrequency: 'yearly', priority: 0.3 },
    { url: canonicalPageUrl('/terms'), lastModified, changeFrequency: 'yearly', priority: 0.3 },
    // Страницы кейсов AI-агентов (/agents/work/*): решение от 10.10.2026 —
    // кейсы индексируем. Приоритет ниже самого раздела /agents: это отдельные
    // проекты, а не точки входа. Список берётся из AGENT_CASES, чтобы новый
    // кейс не пришлось вписывать в карту руками дважды.
    ...AGENT_CASES.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/agents/work/${item.slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
    ...AGENT_CASES.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/en/agents/work/${item.slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
    ...AGENT_CASES.map(
      (item): MetadataRoute.Sitemap[number] => ({
        url: canonicalPageUrl(`/ka/agents/work/${item.slug}`),
        lastModified,
        changeFrequency: 'monthly',
        priority: 0.6,
      }),
    ),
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
