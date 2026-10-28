import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Отдельный адрес вкладки «Заявки»: реальные лиды из таблицы `leads`.
 *
 * До MVP здесь жил парсер чужих сайтов — из-за названия казалось, что заявки
 * и есть его результат. Парсер переехал на вкладку «Парсер», а этот маршрут
 * отдаёт то, что действительно пришло от посетителей.
 */

export const metadata: Metadata = {
  title: 'Заявки',
  description: 'Заявки из виджета: имя, телефон, услуга и статус обработки.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLeadsPage() {
  return <AdminDashboard initialTab="leads" />;
}
