import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Главная админки: вкладку выбирает «Стартовая вкладка» из настроек, а по
 * умолчанию открывается обзор «Требует внимания». `initialTab` здесь не
 * задаём: он имел бы приоритет над настройкой и делал бы её мёртвой.
 */

export const metadata: Metadata = {
  title: 'Панель управления',
  description: 'Клиенты, лиды и аналитика mono в одном месте.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPage() {
  return <AdminDashboard />;
}
