import Link from 'next/link';

import SiteHeader from '@/components/site-header-server';
import ShopFooter from '@/components/shop/shop-footer';
import { blogCopy } from '@/lib/blog-copy';
import { blogPostPath, type BlogLang, type BlogPost } from '@/lib/blog-types';

/**
 * Список статей. Одна разметка на оба языка: /blog показывает ru, /en/blog — en.
 * Язык приходит пропсом, а не вычисляется из pathname: так компонент остаётся
 * серверным и не тянет usePathname в клиентский бандл.
 */
export function BlogIndex({ posts, lang }: { posts: BlogPost[]; lang: BlogLang }) {
  const copy = blogCopy(lang);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-[1160px] px-5 py-14 sm:px-8 sm:py-20">
        <header className="border-b border-agentos-line pb-10">
          <p className="text-[11px] uppercase tracking-[0.08em] text-agentos-faint">{copy.label}</p>
          <h1 className="mt-3 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] sm:text-[54px]">
            {copy.indexTitle}
          </h1>
          <p className="mt-4 max-w-[560px] text-[15px] leading-[1.6] text-agentos-muted">{copy.indexLead}</p>
        </header>

        {posts.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-[18px] text-agentos-muted">{copy.emptyText}</p>
            {copy.emptyCta.external ? (
              <a
                href={copy.emptyCta.href}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                {copy.emptyCta.label}
              </a>
            ) : (
              <Link
                href={copy.emptyCta.href}
                className="mt-6 inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                {copy.emptyCta.label}
              </Link>
            )}
          </div>
        ) : (
          <ul className="mt-10 divide-y divide-agentos-line">
            {posts.map((post) => (
              <li key={post.slug} className="py-8">
                <Link href={blogPostPath(post.slug, lang)} className="group block">
                  <h2 className="text-[22px] font-semibold tracking-[-0.5px] text-agentos-ink transition-colors group-hover:text-agentos-graphite">
                    {post.title}
                  </h2>
                  <p className="mt-2 max-w-[720px] text-[15px] leading-[1.6] text-agentos-muted">
                    {post.description}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3 text-[12px] text-agentos-faint">
                    <time dateTime={post.updated ?? post.date}>
                      {new Date(post.updated ?? post.date).toLocaleDateString(copy.dateLocale)}
                    </time>
                    <span>·</span>
                    <span>{copy.readingTime(post.readingTime)}</span>
                    {post.keywords.slice(0, 3).map((keyword) => (
                      <span
                        key={keyword}
                        className="rounded-full border border-agentos-line px-2 py-0.5 text-[11px] text-agentos-muted"
                      >
                        {keyword}
                      </span>
                    ))}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
      <ShopFooter lang={lang} />
    </div>
  );
}
