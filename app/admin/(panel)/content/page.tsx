import type { Metadata } from 'next';

import AdminDashboardServer from '@/components/admin/admin-dashboard-server';

/**
 * /admin/content — единый Контент-центр.
 *
 * Заменяет две старые вкладки: «Блог» (генератор и список) и «Контент»
 * (календарь). Сверху — входящие, снизу — четыре недели, справа — drawer.
 * Пока только просмотр: данные приходят из защищённого /api/admin/content,
 * генерация и слоты на запись появятся в M3.
 *
 * Адрес отдельный, как у «Стратегии» и «Обучения»: на него ведут закладки,
 * старый /admin/blog редиректит сюда.
 */

export const metadata: Metadata = {
  title: 'Контент-центр',
  description:
    'Очередь тем, календарь публикаций на четыре недели и вышедшие статьи mono в одном экране.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminContentPage() {
  return <AdminDashboardServer initialTab="content" />;
}
