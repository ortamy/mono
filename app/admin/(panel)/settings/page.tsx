import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * Отдельный адрес настроек: /admin/settings открывает ту же админку сразу на
 * вкладке «Настройки». Нужен для прямых ссылок и закладок; пункт меню живёт в
 * подвале сайдбара админки, над «Выйти».
 */

export const metadata: Metadata = {
  title: 'Настройки',
  description:
    'Настройки админки mono: интерфейс, видимые разделы, диагностика и сброс. Хранятся в браузере администратора.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminSettingsPage() {
  return <AdminDashboard initialTab="settings" />;
}
