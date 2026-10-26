import Link from 'next/link';
import { notFound } from 'next/navigation';
import SiteHeader from '@/components/site-header';
import ShopFooter from '@/components/shop/shop-footer';
import { getAllPosts, getAllPostsSync, getPostBySlug, getRelatedPosts } from '@/lib/blog';
import { markdownToHtml } from '@/lib/markdown';
import { buildMetadata } from '@/lib/meta';

export const revalidate = 60; // ISR: новый пост появляется без пересборки

/**
 * Список slug'ов на момент сборки.
 *
 * Нужен не только для префетча: с `output: 'export'` (GitHub Pages) Next
 * требует generateStaticParams у любого динамического маршрута и запрещает
 * пустой массив — см. проверку в next/dist/build/index.js. Поэтому если в
 * базе ещё нет постов, берём статьи из content/blog: иначе сборка статики
 * падает на пустой таблице.
 * На Render страница живёт как ISR, поэтому пост, добавленный после сборки,
 * отдаётся динамически и подхватывается по revalidate (60 с).
 */
export async function generateStaticParams() {
  const posts = await getAllPosts();
  if (posts.length > 0) return posts.map((post) => ({ slug: post.slug }));
  return getAllPostsSync().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return {};
  return buildMetadata({
    title: post.seo_title || post.title,
    description: post.seo_description || post.description,
    path: `/blog/${slug}`,
  });
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  /**
   * Черновик и опечатка в slug должны отдавать 404, а не «мягкую» страницу с
   * кодом 200: иначе поисковик индексирует пустые адреса, а админка не видит,
   * что ссылка битая. Текст ошибки берётся из app/not-found.tsx.
   */
  if (!post) notFound();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    author: { '@type': 'Person', name: post.author },
    publisher: { '@type': 'Organization', name: 'mono.' },
  };

  const related = await getRelatedPosts(slug, 3);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <main id="main-content" className="mx-auto max-w-[760px] px-5 py-14 sm:px-8 sm:py-20">
        <Link href="/blog/" className="text-[13px] text-agentos-muted hover:text-agentos-ink">
          ← Все статьи
        </Link>
        <h1 className="mt-6 text-[32px] font-semibold leading-[1.1] tracking-[-1.5px] sm:text-[44px]">
          {post.title}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-[12px] text-agentos-faint">
          <time dateTime={post.date}>{new Date(post.date).toLocaleDateString('ru-RU')}</time>
          <span>·</span>
          <span>{post.readingTime} мин чтения</span>
          <span>·</span>
          <span>{post.author}</span>
        </div>
        <article
          className="mt-8"
          dangerouslySetInnerHTML={{ __html: markdownToHtml(post.content) }}
        />

        <section className="mt-16 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
          <h2 className="text-[20px] font-semibold text-agentos-ink">Нужен сайт под ваш бизнес?</h2>
          <p className="mt-2 text-[15px] text-agentos-muted">
            Разберём задачу и предложим решение. Бесплатный аудит за 15 минут.
          </p>
          <Link
            href="/audit"
            className="mt-5 inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
          >
            Записаться на аудит
          </Link>
        </section>

        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="text-[18px] font-semibold text-agentos-ink">Похожие статьи</h2>
            <ul className="mt-4 space-y-3">
              {related.map((r) => (
                <li key={r.slug}>
                  <Link href={`/blog/${r.slug}/`} className="text-[15px] text-agentos-muted hover:text-agentos-ink">
                    {r.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <ShopFooter />
    </div>
  );
}
