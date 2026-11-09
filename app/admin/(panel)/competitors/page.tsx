import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * `/admin/competitors` — продуктовая разведка: досье конкурентов и отчёты
 * «что забрать в продукт».
 *
 * Панель живёт в общем дашборде (`initialTab="competitors"`), поэтому переходы
 * по вкладкам не пересоздают дерево, а фильтры и поиск не теряются.
 */

export const metadata: Metadata = {
  title: 'Конкуренты',
  description: 'Конкуренты: AEO-балл, отчёты «что забрать в продукт» и история анализов.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminCompetitorsPage() {
  return <AdminDashboard initialTab="competitors" />;
}
