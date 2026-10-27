import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/education — раздел «Обучение»: критические ситуации, онбординг
 * клиентов и скрипты продаж.
 *
 * Markdown-инструкции живут в `content/education/` и собираются в HTML на этапе
 * сборки (см. `lib/education.ts`), поэтому страница работает и на Render, и в
 * статическом экспорте — API ей не нужен. Вкладка есть в сайдбаре админки; этот
 * адрес нужен для прямых ссылок и закладок.
 */

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Обучение',
  description:
    'Внутренние инструкции mono: критические ситуации, онбординг клиентов и скрипты продаж.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminEducationPage() {
  return <AdminDashboard initialTab="education" />;
}
