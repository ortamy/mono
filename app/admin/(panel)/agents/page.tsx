import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/agents — агенты и их последние результаты.
 * Заменяет внутренний пульт /robots: тот же смысл, но с историей из БД.
 */

export const metadata: Metadata = {
  title: 'Агенты',
  description: 'AI-агенты mono: статус, задачи и последние выполненные запуски.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminAgentsPage() {
  return <AdminDashboard initialTab="agents" />;
}
