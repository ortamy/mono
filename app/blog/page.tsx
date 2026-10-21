import Link from 'next/link';
import UnifiedHeader from '@/components/navigation/unified-header';
import ShopFooter from '@/components/shop/shop-footer';
import { getAllPosts } from '@/lib/blog';
import { buildMetadata } from '@/lib/meta';

export const metadata = buildMetadata({
  title: 'Блог',
  description: 'Заметки о сайтах, дизайне и автоматизации. Реальные кейсы и цифры.',
  path: '/blog',
});

export default function BlogPage() {
  const posts = getAllPosts();
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <UnifiedHeader section="blog" requestHref="/audit" requestLabel="Бесплатный аудит" />
      <main id="main-content" className="mx-auto max-w-[1160px] px-5 py-14 sm:px-8 sm:py-20">
        <header className="border-b border-agentos-line pb-10">
          <p className="text-[11px] uppercase tracking-[0.08em] text-agentos-faint">Блог</p>
          <h1 className="mt-3 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] sm:text-[54px]">
            Заметки и кейсы
          </h1>
          <p className="mt-4 max-w-[560px] text-[15px] leading-[1.6] text-agentos-muted">
            Реальный опыт: цены, сроки, ошибки и решения. Без воды.
          </p>
        </header>

        {posts.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-[18px] text-agentos-muted">Скоро здесь появятся статьи</p>
            <Link
              href="/audit/"
              className="mt-6 inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
            >
              Записаться на аудит
            </Link>
          </div>
        ) : (
          <ul className="mt-10 divide-y divide-agentos-line">
            {posts.map((post) => (
              <li key={post.slug} className="py-8">
                <Link href={`/blog/${post.slug}/`} className="group block">
                  <h2 className="text-[22px] font-semibold tracking-[-0.5px] text-agentos-ink transition-colors group-hover:text-agentos-graphite">
                    {post.title}
                  </h2>
                  <p className="mt-2 max-w-[720px] text-[15px] leading-[1.6] text-agentos-muted">
                    {post.description}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3 text-[12px] text-agentos-faint">
                    <time dateTime={post.updated ?? post.date}>
                      {new Date(post.updated ?? post.date).toLocaleDateString('ru-RU')}
                    </time>
                    <span>·</span>
                    <span>{post.readingTime} мин чтения</span>
                    {post.keywords.slice(0, 3).map((k) => (
                      <span
                        key={k}
                        className="rounded-full border border-agentos-line px-2 py-0.5 text-[11px] text-agentos-muted"
                      >
                        {k}
                      </span>
                    ))}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
      <ShopFooter />
    </div>
  );
}
