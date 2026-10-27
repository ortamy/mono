import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/** Главная админки: по умолчанию открывается обзор «Требует внимания». */

export const metadata: Metadata = {
  title: 'Панель управления',
  description: 'Клиенты, лиды и аналитика mono в одном месте.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPage() {
  return <AdminDashboard initialTab="overview" />;
}
