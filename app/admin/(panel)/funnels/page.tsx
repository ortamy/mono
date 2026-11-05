import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/funnels — прямой адрес вкладки «Воронки».
 *
 * Рендерит ту же админку, что и остальные разделы (`analytics`, `payments`,
 * `settings`): по закладке и после перезагрузки должны быть верхняя панель,
 * переключатель RU/EN, меню и выход. Если отдать здесь только панель воронок,
 * прямой URL станет тупиком — это ловил ревью.
 */

export const metadata: Metadata = {
  title: 'Воронки',
  description: 'Путь клиента: этапы, конверсия, узкие места и здоровье платёжного контура.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminFunnelsPage() {
  return <AdminDashboard initialTab="funnels" />;
}
