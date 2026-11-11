import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import AeoArtifactsBlock from '@/components/admin/agents/aeo/artifacts-block';
import AeoBarCompare from '@/components/admin/agents/aeo/bar-compare';
import AeoBusinessSummary from '@/components/admin/agents/aeo/business-summary';
import AeoChecksTable from '@/components/admin/agents/aeo/checks-table';
import AeoPrintAuto from '@/components/admin/agents/aeo/print-auto';
import AeoPrintToolbar from '@/components/admin/agents/aeo/print-toolbar';
import AeoRadarChart from '@/components/admin/agents/aeo/radar-chart';
import AeoTrustSignals from '@/components/admin/agents/aeo/trust-signals';
import AeoVisibilityBlock from '@/components/admin/agents/aeo/visibility-block';
import { AUDIT_BAND_META, AUDIT_CHECK_META } from '@/data/ai-audit';
import { digits, formatDay, pluralPoints, usd } from '@/lib/admin/aeo/format';
import { profileById } from '@/lib/admin/aeo/profiles';
import { AeoStorageError, getAeoReport, getAeoReportSummary } from '@/lib/admin/aeo/reports';
import type { AeoClientReport, AeoReport, AeoReportSummary } from '@/lib/admin/aeo/types';

/**
 * `/admin/print/aeo/[id]` — печатная версия клиентского отчёта (PDF через
 * `window.print()`).
 *
 * Отдельный роут, а не печатные правила внутри дашборда: документ живёт по
 * законам A4 (один столбец, разрывы страниц, никаких табов и кнопок), и
 * смешивать его с рабочим экраном — значит каждый раз проверять оба режима.
 *
 * Печатается только `clientReport`: Tech Ops — внутренний слой, в PDF для
 * клиента ему не место.
 *
 * Страница вне группы `(panel)` (без AdminGate-обвязки), но под `/admin/**`,
 * поэтому `proxy.ts` её всё равно закрывает от анонимного доступа.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AEO-отчёт · PDF',
  description: 'Печатная версия отчёта AEO-Агента.',
  robots: { index: false, follow: false, nocache: true },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SHELL = 'min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased';
const SHEET = 'mx-auto w-full max-w-[860px] px-6 py-6 print:max-w-none print:px-0 print:py-0';

function checkPain(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.pain.ru ?? 'Проверка не пройдена.';
}

function checkFix(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.fix.ru ?? `Исправьте проверку ${checkId}.`;
}

function Unavailable({ code }: { code: AeoStorageError['code'] }) {
  return (
    <main className={SHELL}>
      <div className={SHEET}>
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <h1 className="text-h3 text-agentos-ink">Печать недоступна</h1>
          <p className="mt-2 text-small text-agentos-muted">
            {code === 'migration_required'
              ? 'Таблица отчётов ещё не создана — выполните миграцию 101_aeo_reports.sql.'
              : 'Хранилище отчётов не отвечает.'}
          </p>
        </section>
      </div>
    </main>
  );
}

function NotReady({ reportId, siteOrigin }: { reportId: string; siteOrigin: string }) {
  return (
    <main className={SHELL}>
      <div className={SHEET}>
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <h1 className="text-h3 text-agentos-ink">Отчёт ещё не готов</h1>
          <p className="mt-2 text-small text-agentos-muted">
            {siteOrigin}: прогон ещё выполняется. Печать станет доступна, когда аудит завершится.
          </p>
          <Link
            href={`/admin/agents/aeo/${reportId}`}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite"
          >
            К отчёту
          </Link>
        </section>
      </div>
    </main>
  );
}

/** Клиентский блок документа. Всё, что ниже, — только он, без техотдела. */
function ClientSheet({ report, client }: { report: AeoReport; client: AeoClientReport }) {
  const band = client.band ? AUDIT_BAND_META[client.band] : null;
  const delta = client.deltaVsBenchmark;
  // Лицо отчёта: поле в JSONB сильнее строки, строка сильнее дефолта. Старые
  // отчёты без обоих полей печатаются как AEO — их вид не меняется.
  const profile = profileById(client.profile ?? report.profile);
  const target =
    client.impact.target?.source === 'absolute'
      ? 'потенциала при исправлении всех провалов'
      : client.impact.target?.source === 'competitor'
        ? 'лучшего конкурента'
        : 'верхнего квартиля базы';

  return (
    <article className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-agentos-line pb-4 break-inside-avoid">
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-agentos-subtle">{profile.kickerPrint.ru}</p>
          <h1 className="mt-1 text-h2 text-agentos-ink">{report.clientLabel || report.siteOrigin}</h1>
          <p className="mt-1 text-small text-agentos-muted">
            <span className="break-all font-mono text-caption text-agentos-ink">
              {client.meta.finalUrl}
            </span>
            <span aria-hidden="true"> · </span>
            снято {formatDay(client.meta.checkedAt)}
          </p>
        </div>

        <div className="text-right">
          <p className="text-eyebrow uppercase text-agentos-subtle">Общий балл</p>
          <p className="mt-1 flex items-baseline justify-end gap-1 text-metric tabular-nums text-agentos-ink">
            {client.score ?? '—'}
            <span className="text-small text-agentos-subtle">/100</span>
          </p>
          <p className="mt-1 text-small text-agentos-muted">{band?.label.ru ?? 'Нет оценки'}</p>
          {band ? <p className="mt-0.5 text-meta text-agentos-subtle">{band.verdict.ru}</p> : null}
          {delta !== null ? (
            <p className="mt-1 text-meta tabular-nums text-agentos-muted">
              {delta < 0 ? '−' : delta > 0 ? '+' : ''}
              {Math.abs(delta)} к медиане рынка
            </p>
          ) : null}
        </div>
      </header>

      <AeoTrustSignals client={client} />
      <AeoVisibilityBlock visibility={client.visibility} variant="report" />
      <AeoBusinessSummary client={client} />

      <section className="grid gap-4 sm:grid-cols-2 break-inside-avoid" aria-label="Профиль и конкуренты">
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <h2 className="text-eyebrow uppercase text-agentos-subtle">Профиль по пяти осям</h2>
          <p className="mt-1 text-meta text-agentos-muted">Пунктир — медиана конкурентов</p>
          <div className="mt-2 flex justify-center">
            <AeoRadarChart axes={client.axes} />
          </div>
        </div>
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <h2 className="text-eyebrow uppercase text-agentos-subtle">Вы и конкуренты</h2>
          <p className="mt-1 text-meta text-agentos-muted">Те же 24 проверки у каждого сайта</p>
          <AeoBarCompare
            competitors={client.competitors}
            slots={Math.max(0, client.competitors.length - 1)}
            className="mt-3"
          />
        </div>
      </section>

      <section
        className="rounded-agentos border border-agentos-line bg-agentos-card p-4 break-inside-avoid"
        aria-label="Бизнес-влияние"
      >
        <h2 className="text-eyebrow uppercase text-agentos-subtle">Бизнес-влияние</h2>

        {client.impact.insufficientData || client.impact.headlineUsd === null ? (
          <p className="mt-2 text-small text-agentos-muted">
            Денежную оценку не считаем: нет базы сравнения — ни нашей выборки, ни прочитанных
            конкурентов.
          </p>
        ) : (
          <>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-metric tabular-nums text-agentos-ink">
              {usd(client.impact.headlineUsd.low)}
              <span className="text-h3 text-agentos-subtle">—</span>
              <span className="text-h3">{usd(client.impact.headlineUsd.high)}</span>
              <span className="text-small text-agentos-subtle">/ мес</span>
            </p>
            <p className="mt-1 text-small text-agentos-muted">
              Оценка разрыва с {target} ({client.impact.target?.score ?? '—'} из 100).
            </p>

            <ul className="mt-3 space-y-2">
              {client.impact.items.map((item) => (
                <li
                  key={item.checkId}
                  className="flex items-start justify-between gap-3 rounded-control border border-agentos-line bg-agentos-bg p-2.5"
                >
                  <p className="min-w-0 text-small text-agentos-muted">{checkPain(item.checkId)}</p>
                  <p className="shrink-0 whitespace-nowrap font-mono text-caption tabular-nums text-agentos-ink">
                    {item.usdMonth ? `${usd(item.usdMonth.low)}–${usd(item.usdMonth.high)}` : '—'}
                  </p>
                </li>
              ))}
            </ul>

            <p className="mt-3 text-meta text-agentos-subtle">
              Допущения: {digits(client.impact.assumptions.aiReferredVisits)} визитов из ИИ в месяц ·
              конверсия {(client.impact.assumptions.conversion * 100).toFixed(1)}% · средний чек{' '}
              {usd(client.impact.assumptions.avgDealUsd)}
            </p>
          </>
        )}
      </section>

      <section
        className="rounded-agentos border border-agentos-line bg-agentos-card p-4 break-inside-avoid"
        aria-label="План действий"
      >
        <h2 className="text-eyebrow uppercase text-agentos-subtle">План действий</h2>
        <p className="mt-1 text-meta text-agentos-muted">Сверху — правки с наибольшим эффектом</p>

        {client.actionPlan.length === 0 ? (
          <p className="mt-2 text-small text-agentos-muted">Все 24 проверки пройдены.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {client.actionPlan.map((item, index) => (
              <li
                key={item.checkId}
                className="flex items-start gap-2.5 rounded-control border border-agentos-line bg-agentos-bg p-2.5 break-inside-avoid"
              >
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card font-mono text-meta tabular-nums text-agentos-muted">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-small text-agentos-ink">{checkFix(item.checkId)}</p>
                  <p className="mt-1 text-meta text-agentos-subtle">
                    +{item.points} {pluralPoints(item.points)}
                  </p>
                  {item.fix ? (
                    <pre className="mt-1.5 whitespace-pre-wrap rounded-control border border-agentos-line bg-agentos-card p-2 font-mono text-caption text-agentos-ink">
                      {item.fix.content}
                    </pre>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <AeoArtifactsBlock artifacts={client.artifacts} />

      {/* Полный чек-лист — приложение к бизнес-отчёту. Отдельная секция и
          принудительный перенос страницы: 24 строки не должны разрывать
          Impact/Action Plan. Сырые ответы LLM и FinOps сюда не попадают. */}
      <div className="print:break-before-page">
        <AeoChecksTable checks={client.checks ?? []} />
      </div>

      <footer className="border-t border-agentos-line pt-3 text-meta text-agentos-subtle">
        mono. · {profile.name.ru} · {client.meta.rubricVersion} · сформировано{' '}
        {formatDay(new Date().toISOString())}
      </footer>
    </article>
  );
}

export default async function AeoPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  let summary: AeoReportSummary | null = null;
  let report: AeoReport | null = null;
  let storageFailure: AeoStorageError | null = null;

  try {
    summary = await getAeoReportSummary(id);
    if (!summary) notFound();
    report = summary.status === 'completed' ? await getAeoReport(id) : null;
  } catch (error) {
    if (!(error instanceof AeoStorageError)) throw error;
    storageFailure = error;
    console.error('[admin/print/aeo/[id]] storage:', error.message);
  }

  if (storageFailure) return <Unavailable code={storageFailure.code} />;
  if (!summary) notFound();

  if (!report?.clientReport) {
    return <NotReady reportId={summary.id} siteOrigin={summary.siteOrigin} />;
  }

  return (
    <main className={SHELL}>
      <style>{`@page { size: A4; margin: 12mm; }`}</style>

      <AeoPrintAuto title={`AEO ${report.siteOrigin} — ${formatDay(report.clientReport.meta.checkedAt)}`} />
      <AeoPrintToolbar reportId={summary.id} />

      <div className={SHEET}>
        <ClientSheet report={report} client={report.clientReport} />
      </div>
    </main>
  );
}
