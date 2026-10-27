import { notFound } from 'next/navigation';

import { BlogArticle } from '@/components/blog/blog-article';
import { BlogIndex } from '@/components/blog/blog-index';
import { getAllPosts, getPostBySlug, getRelatedPosts } from '@/lib/blog';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/blog/[slug] — статья на английском.
 *
 * Про generateStaticParams: с `output: 'export'` Next требует его у любого
 * динамического маршрута и запрещает пустой массив. Если английских статей в
 * базе ещё нет (свежая установка, сборка без env), экспорт падал бы целиком —
 * поэтому отдаём один служебный slug, который рендерит пустой список статей и
 * закрыт от индексации. Как только появляется первая статья, заглушка исчезает.
 */
export const revalidate = 60;

/** Служебный slug для сборки без английских статей. В sitemap не попадает. */
const PLACEHOLDER_SLUG = 'coming-soon';

export async function generateStaticParams() {
  const posts = await getAllPosts('en');
  if (posts.length > 0) return posts.map((post) => ({ slug: post.slug }));
  return [{ slug: PLACEHOLDER_SLUG }];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (slug === PLACEHOLDER_SLUG) {
    return { robots: { index: false, follow: false } };
  }

  const post = await getPostBySlug(slug, 'en');
  if (!post) return {};
  return buildMetadata({
    title: post.seo_title || post.title,
    description: post.seo_description || post.description,
    path: `/en/blog/${slug}`,
    languages: { ru: `/blog/${slug}`, en: `/en/blog/${slug}` },
  });
}

export default async function EnBlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  // Заглушка существует только для того, чтобы статический экспорт не упал на
  // пустом списке статей: показываем пустой блог вместо 404.
  if (slug === PLACEHOLDER_SLUG) {
    return <BlogIndex posts={[]} lang="en" />;
  }

  const post = await getPostBySlug(slug, 'en');
  if (!post) notFound();

  const related = await getRelatedPosts(slug, 3, 'en');
  return <BlogArticle post={post} related={related} lang="en" />;
}
