import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Отдельный адрес аналитики: /admin/analytics открывает ту же админку сразу на
 * вкладке «Аналитика». Нужен для прямых ссылок и закладок; ссылка на маршрут
 * есть в сайдбаре админки.
 */

export const metadata: Metadata = {
  title: 'Аналитика',
  description: 'Внутренние метрики mono: MRR, воронка, диалоги, HITL и системные события.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminAnalyticsPage() {
  return <AdminDashboard initialTab="analytics" />;
}
