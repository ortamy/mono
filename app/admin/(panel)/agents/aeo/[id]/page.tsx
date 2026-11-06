import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import AeoReportView from '@/components/admin/agents/aeo/report-view';
import type { AeoReport, AeoReportSummary } from '@/lib/admin/aeo/types';
import { AeoStorageError, getAeoReport, getAeoReportSummary } from '@/lib/admin/aeo/reports';

/**
 * `/admin/agents/aeo/[id]` — страница отчёта AEO-Агента.
 *
 * Сервер читает первый снимок сам (страница и API ходят в один и тот же
 * repository), поэтому готовый отчёт появляется без клиентского запроса и без
 * мигания «Загружаем». Дальше поллингом управляет `AeoReportView`.
 *
 * Доступ закрыт `proxy.ts` (весь `/admin/**`) и `AdminGate` из `(panel)`-layout:
 * страница не проверяет cookie повторно — это было бы третьей копией логики.
 *
 * `dynamic = 'force-dynamic'` обязателен: статус прогона меняется, и любой кэш
 * отдал бы вчерашний `running` после рестарта.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AEO-отчёт',
  description: 'Отчёт AEO-Агента: профиль, конкуренты, деньги и технические логи.',
  robots: { index: false, follow: false, nocache: true },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGE_SHELL = 'min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased';
const PAGE_CONTAINER = 'mx-auto w-full max-w-6xl px-4 py-8 sm:px-6';

function Unavailable({ code }: { code: AeoStorageError['code'] }) {
  return (
    <main className={PAGE_SHELL}>
      <div className={PAGE_CONTAINER}>
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <h1 className="text-h3 text-agentos-ink">Отчёт недоступен</h1>
          <p className="mt-2 text-small text-agentos-muted">
            {code === 'migration_required'
              ? 'Таблица отчётов ещё не создана — выполните миграцию 101_aeo_reports.sql.'
              : 'Хранилище отчётов не отвечает. Проверьте SUPABASE_URL и SUPABASE_SERVICE_KEY.'}
          </p>
        </section>
      </div>
    </main>
  );
}

export default async function AeoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // id приходит из URL: мусорный сегмент должен давать 404, а не запрос в БД.
  if (!UUID_RE.test(id)) notFound();

  let summary: AeoReportSummary | null = null;
  let report: AeoReport | null = null;
  let storageFailure: AeoStorageError | null = null;

  // Данные читаем в try/catch, JSX собираем после: React не рендерит внутри
  // try, и ошибка разметки не должна попадать в обработчик хранилища.
  try {
    summary = await getAeoReportSummary(id);
    if (!summary) notFound();
    report = summary.status === 'completed' ? await getAeoReport(id) : null;
  } catch (error) {
    if (!(error instanceof AeoStorageError)) throw error;
    storageFailure = error;
    console.error('[admin/agents/aeo/[id]] storage:', error.message);
  }

  if (storageFailure) return <Unavailable code={storageFailure.code} />;
  if (!summary) notFound();

  return (
    <main className={PAGE_SHELL}>
      <div className={PAGE_CONTAINER}>
        <AeoReportView reportId={summary.id} initial={report} initialSummary={summary} />
      </div>
    </main>
  );
}
