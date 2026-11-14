'use client';

import { ArrowRight, Bot } from 'lucide-react';

import type { B2aMetricSummary } from '@/lib/admin/metrics-types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { formatNumber, formatPercent } from './metrics-ui';
import { Card } from './ui';

/**
 * B2A-виджет: агентские платежи через x402 (`x402_payments`, миграция 126).
 *
 * Данные уже посчитаны в `AdminMetrics.b2a` (`buildB2aSummary` в
 * `lib/admin/x402-payments.ts`), поэтому виджет не делает собственных запросов:
 * overview и «Аналитика» обновляют его тем же `/api/admin/metrics`, и цифры не
 * расходятся между вкладками.
 *
 * Что показываем: USDC за 30 дней (только `success`), Settle rate
 * (success / (success + failed), окно 24 ч — как в контракте метрик) и
 * уникальные плательщики за 30 дней (distinct payer успешных строк). Пустая
 * таблица — «Нет данных»; недоступный журнал — отдельный честный статус, а не
 * нули (ноль выручки и отсутствие попыток — разные состояния).
 */
export function B2aWidget({
  b2a,
  loading = false,
  onOpenPayments,
  className,
}: {
  b2a: B2aMetricSummary | null;
  /** Метрики ещё грузятся: показываем скелетон, а не «Нет данных». */
  loading?: boolean;
  /** Переход во вкладку «Платежи» (книга заказов + журнал). */
  onOpenPayments?: () => void;
  className?: string;
}) {
  const { lang, t } = useAdminI18n();
  const copy = t.b2aWidget;

  const attempts = b2a ? b2a.calls30d + b2a.failed30d : 0;
  const unavailable = b2a?.source === 'unavailable';
  const empty = !loading && !unavailable && (!b2a || attempts === 0);

  return (
    <Card className={cn('flex min-h-[190px] flex-col p-5', className)}>
      <div className="flex items-start gap-2.5">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted"
          aria-hidden="true"
        >
          <Bot size={15} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {copy.heading}
          </h3>
          <p className="mt-0.5 text-[10.5px] leading-[1.4] text-agentos-subtle">{copy.subtitle}</p>
        </div>
      </div>

      <div className="mt-4 flex-1">
        {loading && !b2a ? (
          <div className="grid grid-cols-3 gap-2" aria-hidden="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="h-[62px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-bg"
              />
            ))}
          </div>
        ) : unavailable ? (
          <div className="pt-1">
            <p className="text-[12px] font-medium leading-[1.45] text-agentos-ink">
              {copy.unavailable}
            </p>
            <p className="mt-1 text-[10.5px] leading-[1.5] text-agentos-subtle">
              {copy.unavailableHint}
            </p>
          </div>
        ) : empty || !b2a ? (
          <p className="pt-2 text-[12px] leading-[1.55] text-agentos-subtle">{copy.noData}</p>
        ) : (
          <dl className="grid grid-cols-3 gap-2">
            <div className="rounded-agentos border border-agentos-line bg-agentos-bg px-2.5 py-2">
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.revenue30d}
              </dt>
              <dd className="mt-1 text-[16px] font-semibold leading-none tabular-nums text-agentos-ink">
                {/* formatMoney округлил бы центы, а USDC считается до 6 знаков. */}
                {`$${b2a.revenue30dUsd.toFixed(2)}`}
              </dd>
            </div>
            <div className="rounded-agentos border border-agentos-line bg-agentos-bg px-2.5 py-2">
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.settleRate24h}
              </dt>
              <dd className="mt-1 text-[16px] font-semibold leading-none tabular-nums text-agentos-ink">
                {b2a.settleRate24hPct === null
                  ? copy.noData
                  : formatPercent(b2a.settleRate24hPct, 1, lang)}
              </dd>
            </div>
            <div className="rounded-agentos border border-agentos-line bg-agentos-bg px-2.5 py-2">
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.payers30d}
              </dt>
              <dd className="mt-1 text-[16px] font-semibold leading-none tabular-nums text-agentos-ink">
                {formatNumber(b2a.uniquePayers30d, lang)}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {!loading && !unavailable && !empty && b2a && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-agentos-subtle">
          <span>
            {copy.uptime}{' '}
            <strong className="font-medium tabular-nums text-agentos-ink">
              {b2a.availability24hPct === null
                ? copy.noProbes
                : formatPercent(b2a.availability24hPct, 1, lang)}
            </strong>
          </span>
          <span>
            {copy.bazaar}{' '}
            <strong className="font-medium tabular-nums text-agentos-ink">
              {b2a.bazaar.declaredPct === null
                ? copy.noData
                : formatPercent(b2a.bazaar.declaredPct, 0, lang)}
            </strong>
          </span>
          <span>
            {copy.challengeRate}{' '}
            <strong className="font-medium tabular-nums text-agentos-ink">
              {b2a.challengeToSettlePct === null
                ? copy.noData
                : formatPercent(b2a.challengeToSettlePct, 0, lang)}
            </strong>
          </span>
          <span>
            {copy.latencyP95}{' '}
            <strong className="font-medium tabular-nums text-agentos-ink">
              {b2a.latencyP95Ms === null ? copy.noData : `${b2a.latencyP95Ms} ms`}
            </strong>
          </span>
          {(b2a.errors.find((row) => row.errorClass === 'facilitator')?.count ?? 0) > 0 && (
            <span className="text-agentos-down">
              {copy.facilitatorErrors}:{' '}
              {formatNumber(
                b2a.errors.find((row) => row.errorClass === 'facilitator')?.count ?? 0,
                lang,
              )}
            </span>
          )}
        </div>
      )}

      <div className="mt-2 flex items-end justify-between gap-2">
        {!loading && !unavailable && !empty && b2a ? (
          <p className="text-[10px] text-agentos-faint">
            {copy.settleHint(b2a.calls30d, b2a.failed30d)}
            {b2a.truncated ? ` · ${copy.truncated}` : ''}
          </p>
        ) : (
          <span />
        )}
        {onOpenPayments && (
          <button
            type="button"
            onClick={onOpenPayments}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-agentos-ink transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.openPayments}
            <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
      </div>
    </Card>
  );
}
