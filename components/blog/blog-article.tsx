import Link from 'next/link';

import SiteHeader from '@/components/site-header-server';
import ShopFooter from '@/components/shop/shop-footer';
import { blogCopy, type BlogCopy } from '@/lib/blog-copy';
import { blogPostPath, type BlogLang, type BlogPost } from '@/lib/blog-types';
import {
  ARTICLE_MARKDOWN_STYLES,
  markdownToHtml,
  tableOfContents,
  type MarkdownHeading,
} from '@/lib/markdown';

/**
 * Убирает H1 из тела статьи, если он дублирует заголовок страницы.
 *
 * Статьи, написанные до перехода на генератор (content/blog/*.mdx), начинаются
 * с `# Заголовок`, а страница выводит <h1> из title. Два H1 на странице —
 * ошибка разметки: поисковик не понимает, какой из них главный. Срезаем только
 * точное совпадение, остальные заголовки не трогаем.
 */
function stripDuplicateTitle(content: string, title: string): string {
  const lines = content.split('\n');
  const firstMeaningful = lines.findIndex((line) => line.trim() !== '');
  if (firstMeaningful === -1) return content;

  const line = lines[firstMeaningful].trim();
  if (!line.startsWith('# ')) return content;

  const heading = line.replace(/^#\s+/, '').trim().toLowerCase();
  if (heading !== title.trim().toLowerCase()) return content;

  lines.splice(firstMeaningful, 1);
  return lines.join('\n').replace(/^\s+/, '');
}

const PRIMARY_CTA =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite';
const SECONDARY_CTA =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft';

/** Кнопка CTA: внешняя цель — `<a>`, внутренняя — `<Link>`. */
function CtaLink({
  cta,
  variant,
}: {
  cta: BlogCopy['articleCta']['primary'];
  variant: 'primary' | 'secondary';
}) {
  const className = variant === 'primary' ? PRIMARY_CTA : SECONDARY_CTA;

  if (cta.external) {
    return (
      <a href={cta.href} target="_blank" rel="noreferrer" className={className}>
        {cta.label}
      </a>
    );
  }

  return (
    <Link href={cta.href} className={className}>
      {cta.label}
    </Link>
  );
}

/** Оффер в двух видах: липкая карточка в правом rail'е и блок в конце статьи. */
function ArticleCta({
  cta,
  layout,
}: {
  cta: BlogCopy['articleCta'];
  layout: 'rail' | 'inline';
}) {
  if (layout === 'rail') {
    return (
      <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
        <h2 className="text-h3 font-semibold text-agentos-ink">{cta.title}</h2>
        <p className="mt-2 text-small text-agentos-muted">{cta.text}</p>
        <div className="mt-4 flex flex-col gap-2">
          <CtaLink cta={cta.primary} variant="primary" />
          {cta.secondary && <CtaLink cta={cta.secondary} variant="secondary" />}
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
      <h2 className="text-h3-lg font-semibold text-agentos-ink">{cta.title}</h2>
      <p className="mt-3 max-w-[52ch] text-body text-agentos-muted">{cta.text}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <CtaLink cta={cta.primary} variant="primary" />
        {cta.secondary && <CtaLink cta={cta.secondary} variant="secondary" />}
      </div>
    </section>
  );
}

/**
 * Оглавление статьи: H2 из уже отрендеренного HTML.
 *
 * Сворачивать/подсвечивать активный раздел здесь нечем — компонент серверный,
 * а скролл-спай потребовал бы клиентского JS. Ссылки-якоря и sticky-позиция
 * дают навигацию без бандла; подсветка при желании добавляется отдельным
 * клиентским островом.
 */
function ArticleToc({ headings, title }: { headings: MarkdownHeading[]; title: string }) {
  if (headings.length < 2) return null;

  return (
    /*
     * `block` здесь обязателен, а не украшение: в globals.css живёт глобальное
     * `nav { display:flex; gap:32px }` для шапки и подвала. Элементный селектор
     * превращал оглавление в flex-строку: заголовок растягивался на всю высоту
     * блока, список сжимался до ~85 px, а его текст заезжал в колонку статьи.
     * display классом перебивает `nav` по специфичности.
     *
     * `leading-relaxed` и `space-y-2` — воздух между пунктами: в колонке 168 px
     * заголовки переносятся на 2 строки, и при плотном интерлиньяже строки
     * склеивались в одно пятно.
     */
    <nav aria-label={title} className="block">
      <p className="text-eyebrow uppercase text-agentos-faint">{title}</p>
      <ul className="mt-3 space-y-2 border-l border-agentos-line">
        {headings.map((heading) => (
          <li key={heading.id}>
            <a
              href={`#${heading.id}`}
              className="block pl-3 text-small leading-relaxed text-agentos-muted transition-colors hover:text-agentos-ink"
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Страница статьи. Одна на оба языка: разница — в путях (blogPostPath) и
 * текстах (blogCopy), а не в разметке.
 *
 * Раскладка на десктопе — три колонки: оглавление, текст 800-860 px, липкий
 * CTA. Раньше статья жила в колонке 760 px с узким телом: длинный материал
 * растягивался в бесконечную прокрутку. Текст на < xl остаётся одной колонкой,
 * CTA уезжает в конец.
 *
 * Schema.org Article отдаётся здесь же, а не на страницах-обёртках: разметка
 * должна быть ровно одна и совпадать с тем, что видит читатель.
 */
export function BlogArticle({
  post,
  related,
  lang,
}: {
  post: BlogPost;
  related: BlogPost[];
  lang: BlogLang;
}) {
  const copy = blogCopy(lang);
  const articleHtml = markdownToHtml(
    stripDuplicateTitle(post.content, post.title),
    ARTICLE_MARKDOWN_STYLES,
  );
  const headings = tableOfContents(articleHtml);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.seo_description || post.description,
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    inLanguage: lang,
    author: { '@type': 'Person', name: post.author },
    publisher: { '@type': 'Organization', name: 'mono.' },
    keywords: post.keywords.join(', '),
  };

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <main
        id="main-content"
        className="mx-auto w-full max-w-[1500px] px-5 pb-14 pt-8 sm:px-8 sm:pb-20 sm:pt-10"
      >
        <div className="xl:grid xl:grid-cols-[168px_minmax(0,1fr)_220px] xl:items-start xl:gap-8 2xl:grid-cols-[184px_minmax(0,1fr)_240px] 2xl:gap-10">
          {/* Липкость — на самом grid-item: у него высота колонки статьи,
              и sticky есть где «ехать». Внутри обёртки с высотой по контенту
              (как было раньше) sticky не срабатывал вообще. */}
          <div className="hidden xl:sticky xl:top-24 xl:block">
            <ArticleToc headings={headings} title={copy.tocTitle} />
          </div>

          <div className="mx-auto w-full max-w-[720px] xl:mx-auto xl:max-w-[820px]">
            <Link
              href={lang === 'en' ? '/en/blog/' : '/blog/'}
              className="text-small text-agentos-muted transition-colors hover:text-agentos-ink"
            >
              {copy.backToList}
            </Link>

            <header className="mt-5">
              <h1 className="text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
                {post.title}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-agentos-faint">
                <time dateTime={post.date}>
                  {new Date(post.date).toLocaleDateString(copy.dateLocale)}
                </time>
                <span aria-hidden="true">·</span>
                <span>{copy.readingTime(post.readingTime)}</span>
                <span aria-hidden="true">·</span>
                <span>{post.author}</span>
              </div>
            </header>

            <article
              className="mt-8 sm:mt-10"
              dangerouslySetInnerHTML={{ __html: articleHtml }}
            />

            <div className="mt-12 xl:hidden">
              <ArticleCta cta={copy.articleCta} layout="inline" />
            </div>

            {related.length > 0 && (
              <section className="mt-12 border-t border-agentos-line pt-8">
                <h2 className="text-h3 font-semibold text-agentos-ink">{copy.relatedTitle}</h2>
                <ul className="mt-4 space-y-3">
                  {related.map((item) => (
                    <li key={item.slug}>
                      <Link
                        href={blogPostPath(item.slug, lang)}
                        className="text-body text-agentos-muted transition-colors hover:text-agentos-ink"
                      >
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <div className="hidden xl:block">
            <div className="sticky top-24">
              <ArticleCta cta={copy.articleCta} layout="rail" />
            </div>
          </div>
        </div>
      </main>
      <ShopFooter lang={lang} />
    </div>
  );
}
