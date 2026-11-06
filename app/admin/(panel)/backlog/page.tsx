import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/backlog — отдельный экран бэклога.
 *
 * Раньше вкладка жила только в query (`/admin/?tab=backlog`), поэтому у неё не
 * было канонического адреса: «назад», deep link на пункт и возврат после
 * повторного входа работали хуже остальных разделов. Теперь адрес отдельный,
 * как у `/admin/roadmap`; query-адрес остаётся алиасом.
 *
 * Содержимое — данные `/api/admin/backlog` и клиентская панель; страница
 * статическая, защита — proxy.ts + AdminGate в layout (panel).
 */

export const metadata: Metadata = {
  title: 'Бэклог',
  description: 'Пункты продукта mono.: статусы, приоритеты, теги и полные описания.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminBacklogPage() {
  return <AdminDashboard initialTab="backlog" />;
}
