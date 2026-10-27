import { notFound } from 'next/navigation';

import { BlogArticle } from '@/components/blog/blog-article';
import { getAllPosts, getAllPostsSync, getPostBySlug, getRelatedPosts } from '@/lib/blog';
import { buildMetadata } from '@/lib/meta';

/**
 * /blog/[slug] — статья на русском.
 *
 * generateStaticParams обязателен: с `output: 'export'` Next требует его у
 * любого динамического маршрута и запрещает пустой массив. На Render страница
 * живёт как ISR, поэтому статья, добавленная после сборки, тоже откроется.
 */
export const revalidate = 60;

export async function generateStaticParams() {
  const posts = await getAllPosts('ru');
  if (posts.length > 0) return posts.map((post) => ({ slug: post.slug }));
  // База недоступна (локальная сборка без env) — берём статьи из content/blog.
  return getAllPostsSync('ru').map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug, 'ru');
  if (!post) return {};
  return buildMetadata({
    title: post.seo_title || post.title,
    description: post.seo_description || post.description,
    path: `/blog/${slug}`,
    languages: { ru: `/blog/${slug}`, en: `/en/blog/${slug}` },
  });
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug, 'ru');

  /**
   * Черновик, чужой язык и опечатка в slug должны отдавать 404, а не «мягкую»
   * страницу с кодом 200: иначе поисковик индексирует пустые адреса.
   */
  if (!post) notFound();

  const related = await getRelatedPosts(slug, 3, 'ru');
  return <BlogArticle post={post} related={related} lang="ru" />;
}
