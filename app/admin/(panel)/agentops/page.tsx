import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Отдельный адрес вкладки «AgentOps».
 *
 * Нужен для прямых ссылок и возврата после логина: вкладки живут в одном SPA,
 * но `/admin/agentops/` должен открываться, а не отдавать 404. Тот же приём,
 * что у `payments` и `analytics`.
 */

export const metadata: Metadata = {
  title: 'AgentOps',
  description: 'Дашборд B2A: агенты, трафик, отказы и агентские платежи.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminAgentOpsPage() {
  return <AdminDashboard initialTab="agentops" />;
}
