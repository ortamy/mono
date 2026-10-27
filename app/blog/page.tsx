import { BlogIndex } from '@/components/blog/blog-index';
import { getAllPosts } from '@/lib/blog';
import { buildMetadata } from '@/lib/meta';

/**
 * /blog — русский блог. Источник данных: Supabase (blog_posts, lang='ru'),
 * фолбэк — content/blog/*.mdx для локальной сборки без базы.
 *
 * revalidate = 60 (ISR): новая статья появляется на сайте без пересборки.
 * Дополнительно роут сохранения зовёт revalidatePath, поэтому публикация из
 * админки видна сразу, а не через минуту.
 */
export const revalidate = 60;

export const metadata = buildMetadata({
  title: 'Блог',
  description: 'Заметки о сайтах, дизайне и автоматизации. Реальные кейсы и цифры.',
  path: '/blog',
  languages: { ru: '/blog', en: '/en/blog' },
});

export default async function BlogPage() {
  const posts = await getAllPosts('ru');
  return <BlogIndex posts={posts} lang="ru" />;
}
