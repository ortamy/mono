import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import CompetitorReportView from '@/components/admin/competitors/competitor-report-view';

/**
 * `/admin/competitors/[id]` — страница отчёта конкурента.
 *
 * Данные читает клиент через `/api/admin/competitors/[id]`: страница не ходит
 * в Supabase на сервере, поэтому одинаково работает и при неприменённой
 * миграции (покажет баннер из API), и в статическом предпросмотре дашборда.
 *
 * Доступ закрыт `proxy.ts` (весь `/admin/**`) и `AdminGate` из `(panel)`-layout.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Отчёт о конкуренте',
  description: 'Отчёт продуктовой разведки: что забрать в продукт и чем подтверждено.',
  robots: { index: false, follow: false, nocache: true },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGE_SHELL = 'min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased';
const PAGE_CONTAINER = 'mx-auto w-full max-w-6xl px-4 py-8 sm:px-6';

export default async function AdminCompetitorReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // id приходит из URL: мусорный сегмент должен давать 404, а не запрос в API.
  if (!UUID_RE.test(id)) notFound();

  return (
    <main className={PAGE_SHELL}>
      <div className={PAGE_CONTAINER}>
        <CompetitorReportView competitorId={id} />
      </div>
    </main>
  );
}
