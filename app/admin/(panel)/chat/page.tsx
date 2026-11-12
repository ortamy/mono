import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/chat — отдельный экран чата с ИИ.
 *
 * Отдельный адрес, а не только `?tab=chat`: у раздела должен быть канонический
 * URL для «назад», deep link и возврата после повторного входа. Query-адрес
 * остаётся алиасом (см. `tabFromSearch` в admin-dashboard).
 *
 * Данные приходят из `/api/admin/chat` только при открытии вкладки; страница
 * статическая, защита — proxy.ts + AdminGate в layout (panel).
 */

export const metadata: Metadata = {
  title: 'AI Chat',
  description: 'Переписка с ИИ: история в Supabase, для решений по архитектуре между сессиями.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminChatPage() {
  return <AdminDashboard initialTab="chat" />;
}
