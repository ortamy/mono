import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Отдельный адрес для вкладки «Платежи».
 *
 * Нужен не для навигации (вкладки переключаются в одном SPA), а для прямой
 * ссылки: «посмотри, что пришло за октябрь» — это то, чем делятся между собой
 * администраторы. Без страницы такой адрес отдавал бы 404.
 */

export const metadata: Metadata = {
  title: 'Платежи',
  description: 'Книга выручки и счета на криптооплату.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPaymentsPage() {
  return <AdminDashboard initialTab="payments" />;
}
