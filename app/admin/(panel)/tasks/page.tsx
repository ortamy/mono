import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/tasks — задачи агентов: расписание, ручной запуск, история.
 * Отдельный адрес нужен для прямых ссылок и закладок; вкладка живёт в сайдбаре.
 */

export const metadata: Metadata = {
  title: 'Задачи агентов',
  description: 'Расписание, ручной запуск и история задач AI-агентов mono.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminTasksPage() {
  return <AdminDashboard initialTab="tasks" />;
}
