'use client';

/**
 * Страница датасета: таблица сайтов, индекс и методика.
 *
 * Почему отдельная страница, а не модалка: датасет читают и сравнивают 5–15
 * минут, нужны deep link, Ctrl+F и место под 24 проверки выбранного сайта.
 *
 * Пока прогон идёт, страница опрашивает деталь раз в две секунды и показывает
 * уже сохранённые строки: прогресс должен быть виден, даже если сайт завис на
 * середине. Ошибка сети не рушит экран — копится в баннере.
 */

import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchAdminDataset } from '@/lib/admin/client';
import {
  isCanceledDataset,
  type AdminDatasetDetail,
  type AdminDatasetStatus,
} from '@/lib/datasets/admin-types';
import {
  b2aReady,
  missingJsonLd,
  missingLlmsTxt,
  totalScoreCell,
} from '@/lib/datasets/row';
import { summarizeDataset } from '@/lib/datasets/summary';
import type { DatasetSiteResult } from '@/lib/datasets/types';
import { publicPath } from '@/lib/site';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import DatasetActions from './dataset-actions';
import { datasetStatusLabel, datasetStatusTone } from './status';

const POLL_INTERVAL_MS = 2_000;

function isBusy(status: AdminDatasetStatus): boolean {
  return status === 'pending' || status === 'running';
}

type TabId = 'table' | 'index' | 'method';
type FilterId = 'all' | 'error' | 'na';

function scoreTone(value: number | null): string {
  if (value === null) return 'text-agentos-subtle';
  if (value < 40) return 'text-agentos-downText';
  if (value < 60) return 'text-agentos-warn';
  if (value < 80) return 'text-agentos-ink';
  return 'text-agentos-upText';
}

export default function DatasetDetailView({ datasetId }: { datasetId: string }) {
  const { t } = useAdminI18n();
  const copy = t.datasets;
  const router = useRouter();

  const [detail, setDetail] = useState<AdminDatasetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [tab, setTab] = useState<TabId>('table');
  const [filter, setFilter] = useState<FilterId>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<DatasetSiteResult | null>(null);
  const hasDetailRef = useRef(false);

  const load = useCallback(async (cancelled: () => boolean) => {
    const result = await fetchAdminDataset(datasetId);
    if (cancelled()) return false;

    if (!result.ok) {
      // Первый экран и фоновый polling различаются: ошибка сети во время
      // опроса не должна стирать уже показанный индекс.
      if (hasDetailRef.current) setPollError(result.error);
      else setError(result.error);
      setLoading(false);
      return false;
    }

    setDetail(result.dataset);
    hasDetailRef.current = true;
    setError('');
    setPollError('');
    setLoading(false);
    return isBusy(result.dataset.status);
  }, [datasetId]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      const busy = await load(() => cancelled);
      if (!cancelled && busy) timer = setTimeout(tick, POLL_INTERVAL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [load, reloadToken]);

  const summary = useMemo(
    () => (detail ? detail.summary ?? summarizeDataset(detail.sites) : null),
    [detail],
  );

  const sites = useMemo(() => {
    if (!detail) return [];
    const needle = query.trim().toLowerCase();
    return detail.sites.filter((site) => {
      if (filter === 'error' && site.status !== 'error') return false;
      if (filter === 'na' && site.status !== 'js_rendered' && site.status !== 'unreadable') {
        return false;
      }
      if (!needle) return true;
      return (
        site.inputUrl.toLowerCase().includes(needle) ||
        (site.company?.name ?? '').toLowerCase().includes(needle)
      );
    });
  }, [detail, filter, query]);

  if (loading && !detail) {
    return <p className="text-small text-agentos-muted">{copy.loading}</p>;
  }

  if (error || !detail) {
    return (
      <div role="alert" className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-4 py-3 text-small text-agentos-downText">
        <p>{error || copy.error}</p>
        <Link href="/admin/datasets" className="mt-2 inline-block underline underline-offset-2">
          {copy.back}
        </Link>
      </div>
    );
  }

  const busy = isBusy(detail.status);
  const progress = detail.progress.total > 0
    ? Math.round((detail.progress.done / detail.progress.total) * 100)
    : 0;
  const exportReady = detail.status === 'completed' && detail.meta !== null;

  return (
    <div className="space-y-4">
      <Link
        href="/admin/datasets"
        className="inline-flex items-center gap-1.5 text-meta text-agentos-muted transition-colors hover:text-agentos-ink"
      >
        <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
        {copy.back}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-agentos-subtle">{copy.resultTitle}</p>
          <h1 className="mt-1 text-h1 text-agentos-ink">{detail.niche}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
            <span>dataset-{detail.slug}</span>
            <span aria-hidden="true">·</span>
            <span>{detail.totalUrls} URL</span>
            {detail.completedAt ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{detail.completedAt.slice(0, 10)}</span>
              </>
            ) : null}
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 font-medium',
                datasetStatusTone(detail),
              )}
            >
              {datasetStatusLabel(detail, copy)}
            </span>
          </p>
        </div>

        {exportReady ? (
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={publicPath(`/api/admin/datasets/${detail.id}/export?format=csv`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite"
            >
              <Download size={15} strokeWidth={2} aria-hidden="true" />
              {copy.downloadCsv}
            </a>
            <a
              href={publicPath(`/api/admin/datasets/${detail.id}/export?format=json`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
            >
              <Download size={15} strokeWidth={2} aria-hidden="true" />
              {copy.downloadJson}
            </a>
          </div>
        ) : null}
      </header>

      <DatasetActions
        dataset={detail}
        onChanged={() => setReloadToken((token) => token + 1)}
        onDeleted={() => router.push('/admin/datasets')}
        onRetried={(next) => router.push(`/admin/datasets/${next.id}`)}
      />

      {pollError ? (
        <div role="status" className="rounded-control border border-agentos-line bg-agentos-soft px-3 py-2 text-meta text-agentos-muted">
          {pollError}
        </div>
      ) : null}

      {busy ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-small text-agentos-ink">
            <span>{copy.progress(detail.progress.done, detail.progress.total)}</span>
            <span className="text-meta text-agentos-muted">
              {copy.readableLabel} {detail.progress.readable} · {copy.errorsLabel} {detail.progress.errored}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
            <div
              className="h-full rounded-full bg-agentos-ink transition-[width]"
              style={{ width: `${Math.max(2, progress)}%` }}
            />
          </div>
        </div>
      ) : null}

      {detail.status === 'failed' ? (
        <div
          role={isCanceledDataset(detail) ? 'status' : 'alert'}
          className={cn(
            'rounded-agentos border px-4 py-3 text-small',
            isCanceledDataset(detail)
              ? 'border-agentos-line bg-agentos-soft text-agentos-muted'
              : 'border-agentos-downLine bg-agentos-downSoft text-agentos-downText',
          )}
        >
          {isCanceledDataset(detail)
            ? copy.canceledHint
            : `${detail.errorCode}: ${detail.errorMessage ?? '—'}`}
        </div>
      ) : null}

      {summary && (detail.status !== 'failed' || isCanceledDataset(detail)) ? (
        <div className="flex flex-wrap gap-4 border-b border-agentos-line pb-1">
          {(
            [
              ['table', copy.tabTable],
              ['index', copy.tabIndex],
              ['method', copy.tabMethod],
            ] as Array<[TabId, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                '-mb-px border-b-2 pb-2 text-small font-medium transition-colors',
                tab === id
                  ? 'border-agentos-ink text-agentos-ink'
                  : 'border-transparent text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === 'table' ? (
        <section className="space-y-3" aria-label={copy.tabTable}>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', copy.filterAll],
                ['error', copy.filterErrors],
                ['na', copy.filterNotMeasured],
              ] as Array<[FilterId, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={cn(
                  'inline-flex h-8 items-center rounded-control border px-2.5 text-meta font-medium transition-colors',
                  filter === id
                    ? 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk'
                    : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                )}
              >
                {label}
              </button>
            ))}
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.search}
              className="ml-auto h-8 w-full max-w-[260px] rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-meta text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none"
            />
          </div>

          {detail.sites.length === 0 ? (
            <p className="text-small text-agentos-muted">{copy.noSites}</p>
          ) : (
            <div className="overflow-x-auto rounded-agentos border border-agentos-line">
              <table className="w-full min-w-[820px] border-collapse text-meta">
                <caption className="sr-only">{copy.tabTable}</caption>
                <thead className="bg-agentos-soft text-left text-agentos-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">{copy.colUrl}</th>
                    <th className="px-3 py-2 font-medium">{copy.colCompany}</th>
                    <th className="px-3 py-2 font-medium">{copy.colScore}</th>
                    <th className="px-3 py-2 font-medium">{copy.colLlms}</th>
                    <th className="px-3 py-2 font-medium">{copy.colJsonLd}</th>
                    <th className="px-3 py-2 font-medium">{copy.colB2a}</th>
                    <th className="px-3 py-2 font-medium">{copy.colStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  {sites.map((site) => {
                    const isSelected = selected?.line === site.line;
                    return (
                      <tr
                        key={site.line}
                        onClick={() => setSelected(isSelected ? null : site)}
                        className={cn(
                          'cursor-pointer border-t border-agentos-line transition-colors',
                          isSelected ? 'bg-agentos-soft' : 'hover:bg-agentos-soft/60',
                        )}
                      >
                        <td className="max-w-[280px] truncate px-3 py-2 text-agentos-ink" title={site.finalUrl ?? site.inputUrl}>
                          {site.finalUrl ?? site.inputUrl}
                        </td>
                        <td className="max-w-[180px] truncate px-3 py-2 text-agentos-muted">
                          {site.company?.name ?? '—'}
                        </td>
                        <td className={cn('px-3 py-2 font-medium', scoreTone(site.score))}>
                          {totalScoreCell(site)}
                        </td>
                        <td className="px-3 py-2 text-agentos-muted">{missingLlmsTxt(site)}</td>
                        <td className="px-3 py-2 text-agentos-muted">{missingJsonLd(site)}</td>
                        <td className="px-3 py-2 text-agentos-muted">{b2aReady(site)}</td>
                        <td className="px-3 py-2 text-agentos-subtle">{site.status}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {selected ? (
            <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate text-h3 text-agentos-ink">
                    {selected.company?.name ?? selected.finalUrl ?? selected.inputUrl}
                  </h2>
                  <p className="mt-1 text-meta text-agentos-subtle">
                    {selected.inputUrl}
                    {selected.company ? ` · ${copy.companySource}: ${selected.company.source}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-meta text-agentos-muted underline underline-offset-2 hover:text-agentos-ink"
                >
                  {t.common.close}
                </button>
              </div>

              {selected.errorMessage ? (
                <p className="mt-2 text-small text-agentos-downText">
                  {selected.errorCode}: {selected.errorMessage}
                </p>
              ) : null}

              <h3 className="mt-3 text-caption font-medium uppercase text-agentos-subtle">
                {copy.checksTitle}
              </h3>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {(selected.audit?.checks ?? []).map((check) => (
                  <li
                    key={check.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-control bg-agentos-soft px-2.5 py-1.5"
                    title={check.evidence}
                  >
                    <span className="font-mono text-[11.5px] text-agentos-ink">{check.id}</span>
                    <span className="text-meta text-agentos-muted">
                      {check.points}/{check.weight} · {check.status}
                    </span>
                  </li>
                ))}
              </ul>
              {selected.b2a ? (
                <>
                  <h3 className="mt-3 text-caption font-medium uppercase text-agentos-subtle">B2A</h3>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {selected.b2a.checks.map((check) => (
                      <li
                        key={check.id}
                        className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-control bg-agentos-soft px-2.5 py-1.5"
                        title={check.evidence}
                      >
                        <span className="font-mono text-[11.5px] text-agentos-ink">{check.id}</span>
                        <span className="text-meta text-agentos-muted">
                          {check.points}/{check.weight} · {check.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </section>
          ) : (
            <p className="text-meta text-agentos-subtle">{copy.selectHint}</p>
          )}
        </section>
      ) : null}

      {tab === 'index' && summary ? (
        <section className="space-y-4" aria-label={copy.tabIndex}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [copy.readableLabel, `${summary.ok}/${summary.sites}`],
              [copy.averageLabel, summary.score.average === null ? '—' : String(summary.score.average)],
              [copy.medianLabel, summary.score.median === null ? '—' : String(summary.score.median)],
              [copy.b2aReady, `${summary.b2aReady}/${summary.measured.b2a}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
                <p className="text-meta text-agentos-subtle">{label}</p>
                <p className="mt-1 text-h2 text-agentos-ink">{value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
              <p className="text-meta text-agentos-subtle">{copy.missingLlms}</p>
              <p className="mt-1 text-h3 text-agentos-ink">
                {summary.missingLlmsTxt}/{summary.measured.llmsTxt}
              </p>
            </div>
            <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
              <p className="text-meta text-agentos-subtle">{copy.missingJsonLd}</p>
              <p className="mt-1 text-h3 text-agentos-ink">
                {summary.missingJsonLd}/{summary.measured.jsonLd}
              </p>
            </div>
          </div>

          <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
            <p className="text-meta text-agentos-subtle">{copy.bandsLabel}</p>
            <p className="mt-1 text-small text-agentos-ink">
              critical {summary.bands.critical} · watch {summary.bands.watch} · stable{' '}
              {summary.bands.stable} · strong {summary.bands.strong}
            </p>
          </div>

          {summary.topLostChecks.length > 0 ? (
            <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
              <p className="text-meta text-agentos-subtle">Top lost checks</p>
              <ul className="mt-1.5 space-y-1 text-small text-agentos-ink">
                {summary.topLostChecks.map((check) => (
                  <li key={check.id} className="flex items-baseline justify-between gap-3">
                    <span className="font-mono text-meta">{check.id}</span>
                    <span className="text-agentos-muted">
                      {check.points} · {check.sites}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {summary.ok < 10 ? (
            <p className="rounded-control border border-agentos-warn/40 bg-agentos-warn/5 px-3 py-2 text-meta text-agentos-warn">
              {copy.lowSample}
            </p>
          ) : null}
          {detail.summary && detail.summary.cappedSites > 0 ? (
            <p className="text-meta text-agentos-subtle">{copy.capped(detail.summary.cappedSites)}</p>
          ) : null}
        </section>
      ) : null}

      {tab === 'method' && summary ? (
        <section className="max-w-[760px] space-y-3 text-small leading-[1.65] text-agentos-muted" aria-label={copy.tabMethod}>
          <h2 className="text-h3 text-agentos-ink">{copy.methodTitle}</h2>
          <p>{copy.methodBody}</p>
          <p>{copy.methodSample(summary.ok, summary.sites)}</p>
          <p>{copy.methodThreshold(detail.meta?.thresholds.b2aReady ?? 60)}</p>
          <p>{copy.methodCap}</p>
          {detail.meta ? (
            <p>
              {copy.methodVersions(
                detail.meta.versions.aeo,
                detail.meta.versions.b2a,
                detail.meta.versions.dataset,
              )}
            </p>
          ) : null}
          <p className="text-meta text-agentos-subtle">{copy.exportHint}</p>
        </section>
      ) : null}
    </div>
  );
}
