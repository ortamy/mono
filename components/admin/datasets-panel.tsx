'use client';

/**
 * Вкладка «Датасеты»: список прогонов и запуск нового.
 *
 * Панель загружается при первом открытии и сама опрашивает список, пока есть
 * активный прогон (как «Конкуренты»). Один активный датасет глобально: сервер
 * вернёт 409, и модалка покажет «дождитесь завершения», а не второй скан.
 *
 * Данные — только через `/api/admin/datasets`; строки сайтов на этом экране не
 * читаются, чтобы список из 50 датасетов не тянул мегабайты JSON.
 */

import { ArrowUpRight, Database, Plus } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchAdminDatasets } from '@/lib/admin/client';
import { publicPath } from '@/lib/site';
import { isCanceledDataset, type AdminDatasetSummary } from '@/lib/datasets/admin-types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from './i18n';
import DatasetActions from './datasets/dataset-actions';
import DatasetAddModal from './datasets/dataset-add-modal';
import { datasetStatusLabel, datasetStatusTone } from './datasets/status';

const POLL_INTERVAL_MS = 3_000;

function isBusy(dataset: AdminDatasetSummary): boolean {
  return dataset.status === 'pending' || dataset.status === 'running';
}

export default function DatasetsPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();
  const copy = t.datasets;

  const [datasets, setDatasets] = useState<AdminDatasetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const loadedRef = useRef(false);

  const load = useCallback(async (cancelled: () => boolean) => {
    const result = await fetchAdminDatasets();
    if (cancelled()) return false;

    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return false;
    }

    setDatasets(result.datasets);
    setError('');
    setLoading(false);
    loadedRef.current = true;
    return result.datasets.some(isBusy);
  }, []);

  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    if (!loadedRef.current) setLoading(true);

    async function tick() {
      const busy = await load(() => cancelled);
      if (!cancelled && busy) timer = setTimeout(tick, POLL_INTERVAL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [active, load, reloadToken]);

  return (
    <section className="space-y-4" aria-labelledby="admin-datasets-heading">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-agentos-subtle">Micro-datasets</p>
          <h2 id="admin-datasets-heading" className="mt-1 text-h2 text-agentos-ink">
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[720px] text-small text-agentos-muted">{copy.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
          {copy.create}
        </button>
      </header>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-small text-agentos-downText">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            className="underline underline-offset-2 hover:text-agentos-ink"
          >
            {copy.retry}
          </button>
        </div>
      ) : null}

      {loading && datasets.length === 0 ? (
        <p className="text-small text-agentos-muted">{copy.loading}</p>
      ) : null}

      {!loading && !error && datasets.length === 0 ? (
        <div className="rounded-agentos border border-dashed border-agentos-line bg-agentos-card px-6 py-10 text-center">
          <Database size={28} strokeWidth={1.6} className="mx-auto text-agentos-subtle" aria-hidden="true" />
          <p className="mt-3 text-h3 text-agentos-ink">{copy.empty}</p>
          <p className="mx-auto mt-1 max-w-[440px] text-small text-agentos-muted">{copy.emptyHint}</p>
        </div>
      ) : null}

      <ul className="grid gap-3">
        {datasets.map((dataset) => {
          const busy = isBusy(dataset);
          const progress = dataset.progress.total > 0
            ? Math.round((dataset.progress.done / dataset.progress.total) * 100)
            : 0;

          return (
            <li
              key={dataset.id}
              className="rounded-agentos border border-agentos-line bg-agentos-card p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-h3 text-agentos-ink">{dataset.niche}</h3>
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-meta font-medium',
                        datasetStatusTone(dataset),
                      )}
                    >
                      {datasetStatusLabel(dataset, copy)}
                    </span>
                    {busy ? (
                      <span className="text-meta text-agentos-muted">
                        {copy.progress(dataset.progress.done, dataset.progress.total)}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-meta text-agentos-subtle">
                    dataset-{dataset.slug} · {dataset.totalUrls} URL · B2A {dataset.b2a ? 'on' : 'off'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {dataset.status === 'completed' ? (
                    <>
                      <a
                        href={publicPath(`/api/admin/datasets/${dataset.id}/export?format=csv`)}
                        className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
                      >
                        {copy.downloadCsv}
                      </a>
                      <a
                        href={publicPath(`/api/admin/datasets/${dataset.id}/export?format=json`)}
                        className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
                      >
                        {copy.downloadJson}
                      </a>
                    </>
                  ) : null}
                  <Link
                    href={`/admin/datasets/${dataset.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-control border border-agentos-line px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
                  >
                    {copy.open}
                    <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {busy ? (
                <div className="mt-3" aria-hidden="true">
                  <div className="h-1.5 overflow-hidden rounded-full bg-agentos-soft">
                    <div
                      className="h-full rounded-full bg-agentos-ink transition-[width]"
                      style={{ width: `${Math.max(2, progress)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-meta sm:grid-cols-5">
                <div>
                  <dt className="text-agentos-subtle">{copy.readableLabel}</dt>
                  <dd className="font-medium text-agentos-ink">{dataset.readable}/{dataset.totalUrls}</dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">{copy.errorsLabel}</dt>
                  <dd className="font-medium text-agentos-ink">{dataset.errored}</dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">{copy.jsLabel}</dt>
                  <dd className="font-medium text-agentos-ink">{dataset.jsRendered}</dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">{copy.averageLabel}</dt>
                  <dd className="font-medium text-agentos-ink">
                    {dataset.averageScore === null ? '—' : dataset.averageScore}
                  </dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">{copy.medianLabel}</dt>
                  <dd className="font-medium text-agentos-ink">
                    {dataset.medianScore === null ? '—' : dataset.medianScore}
                  </dd>
                </div>
              </dl>

              {dataset.status === 'failed' && dataset.errorMessage ? (
                <p
                  className={cn(
                    'mt-2 text-meta',
                    isCanceledDataset(dataset) ? 'text-agentos-muted' : 'text-agentos-downText',
                  )}
                >
                  {isCanceledDataset(dataset)
                    ? copy.canceledHint
                    : `${dataset.errorCode}: ${dataset.errorMessage}`}
                </p>
              ) : null}

              <div className="mt-3 border-t border-agentos-line pt-3">
                <DatasetActions
                  dataset={dataset}
                  onChanged={() => setReloadToken((token) => token + 1)}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <DatasetAddModal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => {
          setAddOpen(false);
          setReloadToken((token) => token + 1);
        }}
      />
    </section>
  );
}
