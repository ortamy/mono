'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, Coins, RefreshCw } from 'lucide-react';

import { fetchAdminIntents } from '@/lib/admin/client';
import type { AdminIntentRow, AdminIntentSummary } from '@/lib/admin/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Секция «Крипто-счета»: счета BlockBee из `payment_intents`.
 *
 * Показывается внутри вкладки «Платежи» ниже книги выручки: администратор
 * смотрит на деньги целиком — что уже пришло и что висит. Счета, требующие
 * человека (недоплата или открытый счёт старше получаса), вынесены отдельной
 * заметной строкой: именно их и ищут глазами.
 */

/** Порядок статусов в сводке — от «ждём» к «проблема». */
const STATUS_IDS: AdminIntentRow['status'][] = ['open', 'paid', 'expired', 'underpaid'];

const STATUS_PILL: Record<AdminIntentRow['status'], string> = {
  open: 'border-agentos-line bg-agentos-soft text-agentos-graphite',
  paid: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText',
  expired: 'border-agentos-line bg-agentos-bg text-agentos-faint',
  underpaid: 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down',
};

const STATUS_DOT: Record<AdminIntentRow['status'], string> = {
  open: 'bg-agentos-graphite',
  paid: 'bg-agentos-up',
  expired: 'bg-agentos-faint',
  underpaid: 'bg-agentos-down',
};

/** `YYYY-MM-DD` и полный ISO разбираем одинаково: дата из БД — без времени. */
function toTime(value: string): number | null {
  const text = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

function momentLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function amountLabel(value: number, lang: Language): string {
  return `$${value.toLocaleString(localeTag(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function IntentsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [intents, setIntents] = useState<AdminIntentRow[] | null>(null);
  const [summary, setSummary] = useState<AdminIntentSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    requestRef.current += 1;
    const requestId = requestRef.current;

    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');

    const result = await fetchAdminIntents();

    if (requestRef.current !== requestId) return;

    if (result.ok) {
      setIntents(result.intents);
      setSummary(result.summary);
      loadedRef.current = true;
    } else {
      setError(result.error);
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active) return;
    void load(loadedRef.current ? 'refresh' : 'initial');
  }, [active, load]);

  const rows = intents ?? [];
  const firstLoad = intents === null;

  return (
    <section aria-labelledby="admin-heading-intents" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-intents" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            {t.ops.intents.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.ops.intents.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load('refresh')}
          disabled={refreshing || loading}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
        >
          <RefreshCw
            size={12}
            strokeWidth={1.8}
            aria-hidden="true"
            className={refreshing ? 'animate-spin' : undefined}
          />
          {t.ops.intents.refresh}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={() => void load(intents === null ? 'initial' : 'refresh')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {summary && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {STATUS_IDS.map((status) => (
            <span
              key={status}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium',
                STATUS_PILL[status],
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[status])} aria-hidden="true" />
              {t.ops.intents.statuses[status]}
              <span className="tabular-nums">{summary[status]}</span>
            </span>
          ))}
        </div>
      )}

      {summary &&
        (summary.needsAttention > 0 ? (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-agentos border border-agentos-down/40 bg-agentos-down/10 px-4 py-2.5 text-[12px] font-medium text-agentos-down"
          >
            <CircleAlert size={14} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
            {t.ops.intents.attention(summary.needsAttention)}
          </div>
        ) : (
          <p className="mt-3 text-[11.5px] leading-[1.55] text-agentos-subtle">{t.ops.intents.noAttention}</p>
        ))}

      {loading && intents === null ? (
        <Card className="mt-4 overflow-hidden">
          <IntentsSkeleton />
        </Card>
      ) : firstLoad ? null : rows.length === 0 ? (
        <Card className="mt-4 overflow-hidden">
          <EmptyState title={t.ops.intents.empty} />
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[880px] border-collapse text-left">
              <caption className="sr-only">{t.ops.intents.heading}</caption>
              <thead>
                <tr className="border-b border-agentos-line bg-agentos-bg/60">
                  <Th>{t.ops.intents.thCreated}</Th>
                  <Th>{t.ops.intents.thClient}</Th>
                  <Th>{t.ops.intents.thPlan}</Th>
                  <Th className="text-right">{t.ops.intents.thAmount}</Th>
                  <Th>{t.ops.intents.thStatus}</Th>
                  <Th>{t.ops.intents.thAddress}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
                      {momentLabel(row.createdAt, lang)}
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                        {row.accountEmail || '—'}
                      </p>
                      {row.accountName.trim() && (
                        <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{row.accountName}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] font-medium text-agentos-graphite">
                        {t.plans[row.plan]}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right sm:px-5">
                      <span className="text-[13px] font-medium tabular-nums text-agentos-ink">
                        {amountLabel(row.amountUsd, lang)}
                      </span>
                      <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">{row.coin}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
                          STATUS_PILL[row.status],
                        )}
                      >
                        <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[row.status])} aria-hidden="true" />
                        {t.ops.intents.statuses[row.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 sm:px-5">
                      <span
                        className="block max-w-[200px] truncate font-mono text-[11px] text-agentos-graphite"
                        title={row.addressIn}
                      >
                        {row.addressIn}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-agentos-line sm:hidden">
            {rows.map((row) => (
              <li key={row.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                      {row.accountEmail || '—'}
                    </p>
                    <p className="mt-0.5 text-[10.5px] tabular-nums text-agentos-subtle">
                      {momentLabel(row.createdAt, lang)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
                      STATUS_PILL[row.status],
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[row.status])} aria-hidden="true" />
                    {t.ops.intents.statuses[row.status]}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {t.ops.intents.thPlan}
                    </dt>
                    <dd className="mt-0.5 text-[12px] leading-[1.5] text-agentos-graphite">{t.plans[row.plan]}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {t.ops.intents.thAmount}
                    </dt>
                    <dd className="mt-0.5 text-[12px] tabular-nums leading-[1.5] text-agentos-graphite">
                      {amountLabel(row.amountUsd, lang)}{' '}
                      <span className="font-mono text-[10px] uppercase text-agentos-subtle">{row.coin}</span>
                    </dd>
                  </div>
                </dl>

                <p className="mt-2 truncate font-mono text-[11px] text-agentos-muted" title={row.addressIn}>
                  {row.addressIn}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="mt-3 max-w-[720px] text-[11.5px] leading-[1.55] text-agentos-subtle">{t.ops.intents.hint}</p>
    </section>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-5',
        className,
      )}
    >
      {children}
    </th>
  );
}

function IntentsSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          <div className="h-3.5 w-28 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-44 animate-pulse rounded bg-agentos-soft" />
          <div className="ml-auto h-5 w-24 animate-pulse rounded-full bg-agentos-soft" />
          <div className="h-3.5 w-32 animate-pulse rounded bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title }: { title: string }) {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <Coins size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{title}</p>
    </div>
  );
}
