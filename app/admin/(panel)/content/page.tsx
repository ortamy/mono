import type { Metadata } from 'next';

import AdminDashboardServer from '@/components/admin/admin-dashboard-server';

/**
 * /admin/content — календарь публикаций блога.
 *
 * Публикуется отдельной страницей, как «Стратегия» и «Обучение»: календарь
 * нужен редко, а держать его в общем payload админки незачем. Вкладка в
 * сайдбаре ведёт сюда же (components/admin/admin-dashboard.tsx), поэтому адрес
 * остаётся ссылаемым.
 *
 * Данные не рендерятся на сервере: панель забирает их из защищённого
 * /api/admin/content-calendar после проверки сессии.
 */

export const metadata: Metadata = {
  title: 'Контент',
  description: 'Календарь публикаций блога mono: ближайшие четыре недели и вышедшие статьи.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminContentPage() {
  return <AdminDashboardServer initialTab="content" />;
}
