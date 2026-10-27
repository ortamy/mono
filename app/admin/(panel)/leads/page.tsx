import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Отдельный адрес парсера: /admin/leads открывает ту же админку сразу на
 * вкладке «Лиды (Парсер)». Ссылка на этот маршрут есть только в админском
 * сайдбаре — в клиентском кабинете её нет.
 */

export const metadata: Metadata = {
  title: 'Лиды и парсер',
  description: 'Поиск сайтов с чат-виджетами и таблица клиентов mono.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLeadsPage() {
  return <AdminDashboard initialTab="leads" />;
}
