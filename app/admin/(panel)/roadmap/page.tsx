import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/roadmap — отдельная страница стратегии: четыре фазы эволюции mono.
 *
 * Доступ режут два уровня, как у остальных страниц панели: proxy.ts закрывает
 * весь /admin/** до отдачи HTML, а AdminGate в layout (panel) дополнительно
 * проверяет сессию на клиенте. Содержимое статическое — секретов на странице
 * нет, но статусы фаз всё равно видны только администратору.
 */

export const metadata: Metadata = {
  title: 'Стратегия',
  description: 'Четыре фазы развития mono: Solo Founder OS, SMB Deployment, Enterprise Agentic OS и Self-Evolving Enterprise.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminRoadmapPage() {
  return <AdminDashboard initialTab="roadmap" />;
}
