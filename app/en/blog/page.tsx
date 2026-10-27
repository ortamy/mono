import { BlogIndex } from '@/components/blog/blog-index';
import { getAllPosts } from '@/lib/blog';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/blog — английский блог для западного рынка.
 *
 * Отдельная папка, а не [locale] в корне: локаль в проекте уже разведена
 * папками (/en/agents, /ka/…), и один файл на два языка потребовал бы
 * middleware-переписывания путей. Дублирования разметки нет — она живёт в
 * components/blog/blog-index.tsx и принимает lang пропсом.
 */
export const revalidate = 60;

export const metadata = buildMetadata({
  title: 'Blog — AI concierge playbooks',
  description:
    'How clinics, hotels and SaaS recover missed leads with AI concierges: numbers, scripts and setup steps.',
  path: '/en/blog',
  languages: { ru: '/blog', en: '/en/blog' },
});

export default async function EnBlogPage() {
  const posts = await getAllPosts('en');
  return <BlogIndex posts={posts} lang="en" />;
}
