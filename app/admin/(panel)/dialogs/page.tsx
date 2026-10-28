import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/** Прямая ссылка на вкладку «Диалоги»: поддержка приходит сюда из переписки. */

export const metadata: Metadata = {
  title: 'Диалоги',
  description: 'Последние диалоги бота и их расшифровка.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminDialogsPage() {
  return <AdminDashboard initialTab="dialogs" />;
}
