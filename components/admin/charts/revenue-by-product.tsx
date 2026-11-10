'use client';

import { useState } from 'react';
import { BarChart3 } from 'lucide-react';

import type { RevenueByProductChart } from '@/lib/admin/analytics-types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import { formatMoney, formatNumber, formatPercent } from '../metrics-ui';
import { ChartEmpty, ChartFrame } from './chart-frame';
import { niceCeil, productLabel } from './format';

/**
 * График 1 — «Деньги по агентам».
 *
 * Горизонтальные полосы сделаны на HTML, а не на SVG, осознанно: подпись в
 * SVG-баре с `viewBox` шириной ~720 на 375 px рендерится в ~5,7 px и нарушает
 * порог 11 px (docs/ui/QUALITY_FLOOR.md:212). `bar-compare.tsx` по той же
 * причине использует полосы, а не `<svg>`. Геометрия при этом такая же:
 * тонкая дорожка `bg-agentos-soft`, заливка `agentos-ink` у лидера и
 * `agentos-graphite` у остальных.
 *
 * Два режима — одна таблица, два показателя. «Выручка» отвечает «что приносит
 * деньги», «Запуски» — «чем пользуются». Пустая книга заказов переключает режим
 * сама: рисовать ось с нулями было бы хуже, чем показать реальные запуски.
 */

type Mode = 'revenue' | 'runs';

/** Сколько строк помещается в карточку без скролла. */
const MAX_ROWS = 6;

export function RevenueByProductChartCard({ chart, className }: { chart: RevenueByProductChart; className?: string }) {
  const { lang, t } = useAdminI18n();
  const [explicitMode, setExplicitMode] = useState<Mode | null>(null);

  const hasSales = chart.totalUsd > 0 || (chart.subscription?.revenueUsd ?? 0) > 0;
  const hasRuns = chart.rows.some((row) => row.runCount > 0) || (chart.rest?.runCount ?? 0) > 0;
  const autoMode: Mode = !hasSales && hasRuns ? 'runs' : 'revenue';
  const mode: Mode = explicitMode ?? autoMode;

  const sorted = [...chart.rows].sort((left, right) =>
    mode === 'revenue'
      ? right.revenueUsd - left.revenueUsd ||
        right.orderCount - left.orderCount ||
        left.slug.localeCompare(right.slug)
      : right.runCount - left.runCount || left.slug.localeCompare(right.slug),
  );

  const shown = sorted.slice(0, MAX_ROWS);
  const hidden = sorted.slice(MAX_ROWS);

  // «Остальные» считаются из двух источников: агрегат из DTO плюс строки, не
  // влезшие в карточку. Иначе проценты и подпись расходились бы с полосами.
  const restCount = (chart.rest?.count ?? 0) + hidden.length;
  const restRevenue =
    (chart.rest?.revenueUsd ?? 0) + hidden.reduce((total, row) => total + row.revenueUsd, 0);
  const restRuns =
    (chart.rest?.runCount ?? 0) + hidden.reduce((total, row) => total + row.runCount, 0);

  const valueOf = (row: (typeof shown)[number]): number =>
    mode === 'revenue' ? row.revenueUsd : row.runCount;

  const maxValue = Math.max(
    ...shown.map(valueOf),
    restCount > 0 ? (mode === 'revenue' ? restRevenue : restRuns) : 0,
    1,
  );
  const axisMax = niceCeil(maxValue);
  const formatValue = (value: number): string =>
    mode === 'revenue' ? formatMoney(value, 'USD', lang) : formatNumber(value, lang);

  const ariaSummary = [
    ...shown.map((row) => `${productLabel(row, lang)}: ${formatValue(valueOf(row))}`),
    restCount > 0 ? t.analytics.deepRevenueRestRevenue(formatNumber(restCount, lang), formatValue(mode === 'revenue' ? restRevenue : restRuns)) : '',
  ]
    .filter(Boolean)
    .join('; ');

  return (
    <ChartFrame
      className={className}
      title={t.analytics.deepRevenueTitle}
      subtitle={t.analytics.deepRevenueSubtitle}
      icon={BarChart3}
      action={
        <div className="inline-flex overflow-hidden rounded-control border border-agentos-line" role="group" aria-label={t.analytics.deepRevenueTitle}>
          {(['revenue', 'runs'] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setExplicitMode(id)}
              aria-pressed={mode === id}
              className={cn(
                'h-7 px-2 text-meta font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                mode === id
                  ? 'bg-agentos-soft text-agentos-ink'
                  : 'text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {id === 'revenue'
                ? t.analytics.deepRevenueModeRevenue
                : t.analytics.deepRevenueModeRuns}
            </button>
          ))}
        </div>
      }
      footnote={
        <div className="space-y-1">
          <p>
            {chart.subscription
              ? `${t.analytics.deepRevenueSubscription} · ${formatMoney(chart.subscription.revenueUsd, 'USD', lang)} · ${formatNumber(chart.subscription.orderCount, lang)}`
              : `${t.analytics.deepRevenueSubscription} · ${t.analytics.deepRevenueNoSubscription}`}
          </p>
          {mode === 'revenue' && shown.length > 0 ? (
            <p>
              {t.analytics.deepRevenueRunsDetail(
                formatNumber(shown.reduce((total, row) => total + row.runCount, 0), lang),
                formatPercent(
                  (shown.reduce((total, row) => total + row.successRunCount, 0) /
                    Math.max(1, shown.reduce((total, row) => total + row.runCount, 0))) *
                    100,
                  0,
                  lang,
                ),
              )}
            </p>
          ) : !hasSales && hasRuns ? (
            <p>{t.analytics.deepRevenueEmptyHint}</p>
          ) : null}
        </div>
      }
    >
      {chart.source === 'unavailable' ? (
        <ChartEmpty title={t.analytics.noData} hint={t.analytics.deepRevenueUnavailable} />
      ) : shown.length === 0 ? (
        <ChartEmpty
          title={t.analytics.deepRevenueEmpty}
          hint={
            chart.subscription
              ? t.analytics.deepRevenueOnlySubscription
              : t.analytics.deepRevenueEmptyHint
          }
        />
      ) : (
        <div>
          {!hasSales && hasRuns ? (
            <p className="mb-3 rounded-control border border-agentos-line bg-agentos-bg px-2.5 py-1.5 text-meta leading-relaxed text-agentos-muted">
              {t.analytics.deepRevenueEmpty} · {t.analytics.deepRevenueEmptyHint}
            </p>
          ) : null}

          <ul className="space-y-2.5" aria-label={t.analytics.deepRevenueAria(ariaSummary)}>
            {shown.map((row, index) => {
              const value = valueOf(row);
              const width = Math.max(2, Math.min(100, (value / axisMax) * 100));
              const isLeader = index === 0 && value > 0 && shown.length > 1;
              return (
                <li key={row.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span
                      className={cn(
                        'min-w-0 truncate text-small',
                        index === 0 ? 'font-medium text-agentos-ink' : 'text-agentos-graphite',
                      )}
                      title={productLabel(row, lang)}
                    >
                      {productLabel(row, lang)}
                      {isLeader ? (
                        <span className="ml-1.5 rounded-full border border-agentos-upLine bg-agentos-upSoft px-1.5 py-0.5 align-middle text-meta text-agentos-upText">
                          {t.analytics.deepRevenueLeader}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 font-mono text-small font-medium tabular-nums text-agentos-ink">
                      {formatValue(value)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-agentos-soft">
                    <div
                      className={cn('h-full rounded-full', index === 0 ? 'bg-agentos-ink' : 'bg-agentos-graphite')}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          {restCount > 0 ? (
            <p className="mt-3 text-meta text-agentos-subtle">
              {mode === 'revenue'
                ? t.analytics.deepRevenueRestRevenue(
                    formatNumber(restCount, lang),
                    formatMoney(restRevenue, 'USD', lang),
                  )
                : t.analytics.deepRevenueRestRuns(
                    formatNumber(restCount, lang),
                    formatNumber(restRuns, lang),
                  )}
            </p>
          ) : null}

          <div className="mt-3 flex justify-between font-mono text-meta tabular-nums text-agentos-subtle">
            <span>{formatValue(0)}</span>
            <span>{formatValue(axisMax / 2)}</span>
            <span>{formatValue(axisMax)}</span>
          </div>
        </div>
      )}
    </ChartFrame>
  );
}
