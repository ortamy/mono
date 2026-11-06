import type { Metadata } from 'next';

import AdminDashboard from '@/components/admin/admin-dashboard-server';

/**
 * /admin/docs — внутренняя документация внутри админки.
 *
 * Раньше она жила отдельной страницей `/docs` со своей шапкой сайта; теперь
 * открывается в общем каркасе (сайдбар, топ-бар, Vercel-палитра). Старый адрес
 * отдаёт 301 на этот маршрут (см. `proxy.ts`, `isDocsPath`).
 *
 * Markdown собирается на этапе сборки (`lib/docs.ts`), поэтому серверный API
 * вкладке не нужен: страница работает и на Render, и в статическом экспорте.
 * `force-static` обязателен по той же причине, что и у `/admin/education`:
 * `getDocs()` читает `fs` только на сервере и только для этого маршрута.
 */

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Документация',
  description:
    'Внутренняя документация mono.: продукт, архитектура, разработка, UI-система, маркетинг и архив принятых решений.',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminDocsPage() {
  return <AdminDashboard initialTab="docs" />;
}
