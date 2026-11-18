import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * `/admin/datasets` — микро-датасеты «AEO Readiness Index for <ниша>».
 *
 * Панель живёт в общем дашборде (`initialTab="datasets"`), поэтому переходы по
 * вкладкам не пересоздают дерево, а поллинг активного прогона продолжается.
 */

export const metadata: Metadata = {
  title: 'Датасеты',
  description: 'Микро-датасеты AEO Readiness Index: скан конкурентов, CSV и JSON.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminDatasetsPage() {
  return <AdminDashboard initialTab="datasets" />;
}
