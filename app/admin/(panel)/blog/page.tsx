import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/blog — статьи: AI-черновик, правка, публикация.
 * Данные живут в Supabase (blog_posts), не в файлах: диск Render эфемерный.
 */

export const metadata: Metadata = {
  title: 'Блог',
  description: 'Статьи блога mono: черновики, публикация и SEO-поля.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminBlogPage() {
  return <AdminDashboard initialTab="blog" />;
}
