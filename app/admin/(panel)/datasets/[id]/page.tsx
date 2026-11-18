import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import DatasetDetailView from '@/components/admin/datasets/dataset-detail-view';

/**
 * `/admin/datasets/[id]` — индекс, таблица сайтов и методика.
 *
 * Данные читает клиент через `/api/admin/datasets/[id]`: страница не ходит в
 * Supabase на сервере и одинаково переживает неприменённую миграцию 129
 * (покажет баннер из API). Доступ закрыт `proxy.ts` и `AdminGate` из layout.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Датасет',
  description: 'AEO Readiness Index: таблица сайтов, индекс и методика.',
  robots: { index: false, follow: false, nocache: true },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGE_SHELL = 'min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased';
const PAGE_CONTAINER = 'mx-auto w-full max-w-6xl px-4 py-8 sm:px-6';

export default async function AdminDatasetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Мусорный сегмент URL должен давать 404, а не запрос в API.
  if (!UUID_RE.test(id)) notFound();

  return (
    <main className={PAGE_SHELL}>
      <div className={PAGE_CONTAINER}>
        <DatasetDetailView datasetId={id} />
      </div>
    </main>
  );
}
