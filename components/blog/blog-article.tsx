import Link from 'next/link';

import SiteHeader from '@/components/site-header-server';
import ShopFooter from '@/components/shop/shop-footer';
import { blogCopy } from '@/lib/blog-copy';
import { blogPostPath, type BlogLang, type BlogPost } from '@/lib/blog-types';
import { markdownToHtml } from '@/lib/markdown';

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

/**
 * Страница статьи. Одна на оба языка: разница — в путях (blogPostPath) и
 * текстах (blogCopy), а не в разметке.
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
      <main id="main-content" className="mx-auto max-w-[760px] px-5 py-14 sm:px-8 sm:py-20">
        <Link
          href={lang === 'en' ? '/en/blog/' : '/blog/'}
          className="text-[13px] text-agentos-muted hover:text-agentos-ink"
        >
          {copy.backToList}
        </Link>
        <h1 className="mt-6 text-[32px] font-semibold leading-[1.1] tracking-[-1.5px] sm:text-[44px]">
          {post.title}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-[12px] text-agentos-faint">
          <time dateTime={post.date}>{new Date(post.date).toLocaleDateString(copy.dateLocale)}</time>
          <span>·</span>
          <span>{copy.readingTime(post.readingTime)}</span>
          <span>·</span>
          <span>{post.author}</span>
        </div>
        <article
          className="mt-8"
          dangerouslySetInnerHTML={{ __html: markdownToHtml(stripDuplicateTitle(post.content, post.title)) }}
        />

        <section className="mt-16 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
          <h2 className="text-[20px] font-semibold text-agentos-ink">{copy.articleCta.title}</h2>
          <p className="mt-2 text-[15px] text-agentos-muted">{copy.articleCta.text}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {copy.articleCta.primary.external ? (
              <a
                href={copy.articleCta.primary.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                {copy.articleCta.primary.label}
              </a>
            ) : (
              <Link
                href={copy.articleCta.primary.href}
                className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                {copy.articleCta.primary.label}
              </Link>
            )}
            {copy.articleCta.secondary && (
              <a
                href={copy.articleCta.secondary.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
              >
                {copy.articleCta.secondary.label}
              </a>
            )}
          </div>
        </section>

        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="text-[18px] font-semibold text-agentos-ink">{copy.relatedTitle}</h2>
            <ul className="mt-4 space-y-3">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={blogPostPath(item.slug, lang)}
                    className="text-[15px] text-agentos-muted hover:text-agentos-ink"
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <ShopFooter lang={lang} />
    </div>
  );
}
