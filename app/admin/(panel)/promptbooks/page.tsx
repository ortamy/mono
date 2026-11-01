import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/promptbooks — библиотека статических системных промптов.
 * Отдельный адрес нужен для прямых ссылок и закладок; вкладка живёт в сайдбаре.
 */

export const metadata: Metadata = {
  title: 'Промптбуки',
  description: 'Библиотека статических системных промптов mono: текст, категория, копирование и запуск.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPromptbooksPage() {
  return <AdminDashboard initialTab="promptbooks" />;
}
