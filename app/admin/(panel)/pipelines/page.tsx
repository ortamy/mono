import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/pipelines — визуальный конструктор Execution Graph.
 *
 * Отдельный маршрут, потому что редактору нужен свой экран и React Flow;
 * внутри — та же админская оболочка, что у остальных вкладок.
 * Защита: proxy.ts + AdminGate в layout `(panel)`, API — adminRequestLogin.
 */

export const metadata: Metadata = {
  title: 'Графы',
  description: 'Конструктор графов (Execution Graph): агенты, HITL, ретраи и условные переходы.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPipelinesPage() {
  return <AdminDashboard initialTab="pipelines" />;
}
