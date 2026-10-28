'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, Receipt, RefreshCw } from 'lucide-react';

import { fetchAdminPayments } from '@/lib/admin/client';
import type { AdminPaymentRow, AdminPaymentSummary } from '@/lib/admin/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { IntentsPanel } from './intents-panel';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладка «Платежи»: книга выручки из таблицы `payments`.
 *
 * Данные приходят из /api/admin/payments отдельным запросом, а не вместе с
 * обзором: за год записей может быть несколько сотен, и грузить их при заходе
 * на «Клиентов» незачем. Пока вкладка не открыта, запрос не уходит.
 *
 * Период переключается локальным состоянием: 0 — «всё время», и в этом случае
 * параметр `days` на сервер не передаётся вовсе, чтобы фильтр по умолчанию
 * остался за роутом.
 */

/** Периоды книги выручки в днях. 0 — «всё время» (параметр не передаётся). */
const PERIODS = [0, 30, 90] as const;

/**
 * Разбор даты из БД. `YYYY-MM-DD` разбираем как полдень локального времени:
 * полночь UTC в отрицательных часовых поясах показала бы предыдущий день.
 */
function toTime(value: string): number | null {
  const text = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

function dayLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function amountLabel(value: number, lang: Language): string {
  return value.toLocaleString(localeTag(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function PaymentsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [days, setDays] = useState<number>(0);
  const [payments, setPayments] = useState<AdminPaymentRow[] | null>(null);
  const [summary, setSummary] = useState<AdminPaymentSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(async (daysValue: number, mode: 'initial' | 'refresh') => {
    requestRef.current += 1;
    const requestId = requestRef.current;

    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');

    const result = await fetchAdminPayments(daysValue > 0 ? { days: daysValue } : {});

    // Пока запрос летел, период могли переключить: устаревший ответ не должен
    // перебить свежий.
    if (requestRef.current !== requestId) return;

    if (result.ok) {
      setPayments(result.payments);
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
    void load(days, loadedRef.current ? 'refresh' : 'initial');
  }, [active, days, load]);

  const rows = payments ?? [];
  const firstLoad = payments === null;

  return (
    <>
      <section aria-labelledby="admin-heading-payments">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="admin-heading-payments" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
              {t.ops.payments.heading}
            </h2>
            <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
              {t.ops.payments.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label={t.ops.payments.periodAria}
              className="inline-flex items-center gap-0.5 rounded-control border border-agentos-line bg-agentos-card p-0.5"
            >
              {PERIODS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={days === value}
                  onClick={() => setDays(value)}
                  className={cn(
                    'inline-flex h-7 items-center whitespace-nowrap rounded-[4px] px-2.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                    days === value
                      ? 'bg-agentos-soft text-agentos-ink'
                      : 'text-agentos-muted hover:text-agentos-ink',
                  )}
                >
                  {value === 0
                    ? t.ops.payments.periodAll
                    : value === 30
                      ? t.ops.payments.period30
                      : t.ops.payments.period90}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void load(days, payments === null ? 'initial' : 'refresh')}
              disabled={refreshing || loading}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
            >
              <RefreshCw
                size={12}
                strokeWidth={1.8}
                aria-hidden="true"
                className={refreshing ? 'animate-spin' : undefined}
              />
              {t.common.refresh}
            </button>
          </div>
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
              onClick={() => void load(days, payments === null ? 'initial' : 'refresh')}
              className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
            >
              {t.common.retry}
            </button>
          </div>
        )}

        {summary && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-muted">
                {t.ops.payments.countLabel(summary.count)}
              </span>
              {summary.byCurrency.map((item) => (
                <span
                  key={item.currency}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-agentos-ink/20 bg-agentos-soft px-2.5 text-[11px] tabular-nums text-agentos-ink"
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                    {item.currency}
                  </span>
                  {amountLabel(item.amount, lang)}
                </span>
              ))}
            </div>
            <p className="mt-2 max-w-[640px] text-[11px] leading-[1.55] text-agentos-subtle">
              {t.ops.payments.mixedCurrency}
            </p>
          </div>
        )}

        {loading && payments === null ? (
          <Card className="mt-4 overflow-hidden">
            <PaymentsSkeleton />
          </Card>
        ) : firstLoad ? null : rows.length === 0 ? (
          <Card className="mt-4 overflow-hidden">
            <EmptyState title={t.ops.payments.empty} description={t.ops.payments.emptyHint} />
          </Card>
        ) : (
          <Card className="mt-4 overflow-hidden">
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[960px] border-collapse text-left">
                <caption className="sr-only">{t.ops.payments.heading}</caption>
                <thead>
                  <tr className="border-b border-agentos-line bg-agentos-bg/60">
                    <Th>{t.ops.payments.thDate}</Th>
                    <Th>{t.ops.payments.thClient}</Th>
                    <Th>{t.ops.payments.thPlan}</Th>
                    <Th className="text-right">{t.ops.payments.thAmount}</Th>
                    <Th>{t.ops.payments.thMethod}</Th>
                    <Th>{t.ops.payments.thProvider}</Th>
                    <Th>{t.ops.payments.thNote}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
                        {dayLabel(row.paidAt, lang)}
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
                          {amountLabel(row.amount, lang)}
                        </span>
                        <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">
                          {row.currency}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] text-agentos-graphite sm:px-5">
                        {t.paymentMethods[row.method]}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[11px] text-agentos-graphite sm:px-5">
                        {row.provider || t.ops.payments.manualProvider}
                      </td>
                      <td className="px-4 py-3.5 sm:px-5">
                        <p
                          className="max-w-[220px] truncate text-[11.5px] leading-[1.5] text-agentos-muted"
                          title={row.note.trim() || undefined}
                        >
                          {row.note.trim() || '—'}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* На телефоне семь колонок не помещаются: строка раскладывается
                карточкой, чтобы дата, сумма и способ были видны без прокрутки. */}
            <ul className="divide-y divide-agentos-line sm:hidden">
              {rows.map((row) => (
                <li key={row.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                        {row.accountEmail || '—'}
                      </p>
                      {row.accountName.trim() && (
                        <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{row.accountName}</p>
                      )}
                    </div>
                    <p className="shrink-0 whitespace-nowrap text-right text-[13px] font-medium tabular-nums text-agentos-ink">
                      {amountLabel(row.amount, lang)}
                      <span className="ml-1 font-mono text-[10px] uppercase text-agentos-subtle">{row.currency}</span>
                    </p>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div>
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.payments.thDate}
                      </dt>
                      <dd className="mt-0.5 text-[12px] tabular-nums leading-[1.5] text-agentos-graphite">
                        {dayLabel(row.paidAt, lang)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.payments.thPlan}
                      </dt>
                      <dd className="mt-0.5 text-[12px] leading-[1.5] text-agentos-graphite">{t.plans[row.plan]}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.payments.thMethod}
                      </dt>
                      <dd className="mt-0.5 text-[12px] leading-[1.5] text-agentos-graphite">
                        {t.paymentMethods[row.method]}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.payments.thProvider}
                      </dt>
                      <dd className="mt-0.5 truncate font-mono text-[11px] leading-[1.5] text-agentos-graphite">
                        {row.provider || t.ops.payments.manualProvider}
                      </dd>
                    </div>
                  </dl>

                  {row.note.trim() && (
                    <p className="mt-2 break-words text-[11.5px] leading-[1.5] text-agentos-muted">{row.note}</p>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      <IntentsPanel active={active} />
    </>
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

function PaymentsSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          <div className="h-3.5 w-20 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-48 animate-pulse rounded bg-agentos-soft" />
          <div className="h-5 w-16 animate-pulse rounded-full bg-agentos-soft" />
          <div className="ml-auto h-3.5 w-14 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-20 animate-pulse rounded bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <Receipt size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[380px] text-[12.5px] leading-[1.6] text-agentos-muted">{description}</p>
    </div>
  );
}
