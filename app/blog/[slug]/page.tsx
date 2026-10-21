import { MDXRemote } from 'next-mdx-remote/rsc';
import Link from 'next/link';
import UnifiedHeader from '@/components/navigation/unified-header';
import ShopFooter from '@/components/shop/shop-footer';
import { getAllPosts, getPostBySlug, getRelatedPosts } from '@/lib/blog';
import { buildMetadata } from '@/lib/meta';

export const dynamic = 'force-static';

const mdxComponents = {
  h2: (props: any) => (
    <h2 className="mt-10 text-[24px] font-semibold tracking-[-0.5px] text-agentos-ink" {...props} />
  ),
  h3: (props: any) => (
    <h3 className="mt-6 text-[18px] font-semibold text-agentos-ink" {...props} />
  ),
  p: (props: any) => (
    <p className="mt-4 text-[16px] leading-[1.7] text-agentos-muted" {...props} />
  ),
  ul: (props: any) => <ul className="mt-4 list-disc space-y-2 pl-6 text-agentos-muted" {...props} />,
  ol: (props: any) => <ol className="mt-4 list-decimal space-y-2 pl-6 text-agentos-muted" {...props} />,
  li: (props: any) => <li className="text-[16px] leading-[1.6]" {...props} />,
  code: (props: any) => (
    <code className="rounded bg-agentos-soft px-1.5 py-0.5 font-mono text-[13px] text-agentos-ink" {...props} />
  ),
  blockquote: (props: any) => (
    <blockquote className="mt-4 border-l-2 border-agentos-line pl-4 italic text-agentos-muted" {...props} />
  ),
  a: (props: any) => (
    <a className="text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite" {...props} />
  ),
  table: (props: any) => (
    <div className="mt-6 overflow-x-auto">
      <table className="w-full border-collapse text-[14px]" {...props} />
    </div>
  ),
  th: (props: any) => (
    <th className="border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink" {...props} />
  ),
  td: (props: any) => (
    <td className="border border-agentos-line px-3 py-2 text-agentos-muted" {...props} />
  ),
};

export async function generateStaticParams() {
  return getAllPosts({ includeAll: true }).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug, { includeAll: true });
  if (!post) return {};
  return buildMetadata({
    title: post.title,
    description: post.description,
    path: `/blog/${slug}`,
  });
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug, { includeAll: true });
  if (!post) {
    return (
      <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
        <UnifiedHeader section="blog" requestHref="/audit" requestLabel="Бесплатный аудит" />
        <main id="main-content" className="mx-auto max-w-[1160px] px-5 py-20 text-center">
          <p className="text-[18px] text-agentos-muted">Статья не найдена</p>
        </main>
        <ShopFooter />
      </div>
    );
  }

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

  const related = getRelatedPosts(slug, 3);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <UnifiedHeader section="blog" requestHref="/audit" requestLabel="Бесплатный аудит" />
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
        <article className="mt-8">
          <MDXRemote source={post.content} components={mdxComponents} />
        </article>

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
