'use client';

import { TrendingUp } from 'lucide-react';

import type { MarginChart } from '@/lib/admin/analytics-types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import { formatMetricDate, formatMoney, formatNumber, formatPercent } from '../metrics-ui';
import { ChartEmpty, ChartFrame } from './chart-frame';
import { niceCeil, productLabel } from './format';

/**
 * График 3 — «Маржа AI»: расход на токены против выручки.
 *
 * Обе линии в одной шкале USD: вторая ось справа выглядела бы точнее, но она
 * позволяет «подтянуть» красную линию к зелёной и создать ложное впечатление,
 * что мы в плюсе. Одна шкала честнее, а разницу показывают числа под графиком.
 *
 * SVG рисует только линии (`viewBox 0 0 100 100`, `preserveAspectRatio="none"`),
 * подписи осей — HTML. Причина та же, что у `Sparkline`: на 375 px текст в
 * широком `viewBox` сжимается ниже 11 px.
 *
 * Если телеметрия неполная (`pricedPct < 100`), сумма расхода — минимум. Это
 * пишется строкой, а не подразумевается.
 */

const GRID_LINES = [25, 50, 75] as const;

function pathOf(values: readonly number[], axisMax: number): string {
  if (values.length === 0) return '';
  const denominator = Math.max(1, axisMax);
  return values
    .map((value, index) => {
      const x = values.length <= 1 ? 50 : (index / (values.length - 1)) * 100;
      const y = 100 - Math.max(0, Math.min(1, value / denominator)) * 100;
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

export function MarginLinesChartCard({ chart, className }: { chart: MarginChart; className?: string }) {
  const { lang, t } = useAdminI18n();

  const revenueValues = chart.series.map((point) => point.revenueUsd);
  const costValues = chart.series.map((point) => point.costUsd);
  const peak = Math.max(...revenueValues, ...costValues, 1);
  const axisMax = niceCeil(peak);

  const revenuePath = pathOf(revenueValues, axisMax);
  const costPath = pathOf(costValues, axisMax);
  const revenueArea =
    revenuePath && revenueValues.length > 0
      ? `${revenuePath} L 100 100 L 0 100 Z`
      : '';

  const dates = chart.series.map((point) => point.date);
  const xLabelIndexes = (() => {
    if (dates.length <= 3) return dates.map((_, index) => index);
    const step = Math.max(1, Math.floor((dates.length - 1) / 4));
    const indexes = [0, step, step * 2, step * 3, dates.length - 1];
    return Array.from(new Set(indexes.filter((index) => index >= 0 && index < dates.length)));
  })();

  // Три подписи по вертикали: верх, середина, ноль. Четыре давали бы дроби
  // вида «$1 333» — на оси это читается как ошибка, а не как шкала.
  const ticks = [axisMax, axisMax / 2, 0];

  const marginPct = chart.totals.marginPct;
  const marginLabel =
    marginPct === null
      ? null
      : marginPct >= 0
        ? t.analytics.deepMarginPositive(formatPercent(Math.abs(marginPct), 0, lang))
        : t.analytics.deepMarginNegative(formatPercent(Math.abs(marginPct), 0, lang));

  const losses = chart.byProduct.filter((row) => row.marginUsd < 0).slice(0, 3);
  const ariaSummary = [
    `${t.analytics.deepMarginRevenue}: ${formatMoney(chart.totals.revenueUsd, 'USD', lang)}`,
    `${t.analytics.deepMarginCost}: ${formatMoney(chart.totals.costUsd, 'USD', lang)}`,
    `${t.analytics.deepMarginValue}: ${formatMoney(chart.totals.marginUsd, 'USD', lang)}`,
  ].join(', ');

  const isEmpty = chart.source === 'empty';
  const hasOnlyCost = chart.totals.revenueUsd === 0 && chart.totals.costUsd > 0;

  return (
    <ChartFrame
      className={className}
      title={t.analytics.deepMarginTitle}
      subtitle={t.analytics.deepMarginSubtitle}
      icon={TrendingUp}
      action={
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-meta">
          <span className="inline-flex items-center gap-1.5 text-agentos-muted">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-agentos-up" />
            {t.analytics.deepMarginRevenue}
            <span className="font-mono tabular-nums text-agentos-ink">
              {formatMoney(chart.totals.revenueUsd, 'USD', lang)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-agentos-muted">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-agentos-down" />
            {t.analytics.deepMarginCost}
            <span className="font-mono tabular-nums text-agentos-ink">
              {formatMoney(chart.totals.costUsd, 'USD', lang)}
            </span>
          </span>
        </div>
      }
      footnote={
        <div className="space-y-1">
          {chart.coverage.pricedPct < 100 && chart.coverage.runs > 0 ? (
            <p className="text-agentos-graphite">
              {t.analytics.deepMarginCoverageWarn(
                formatNumber(chart.coverage.runs - chart.coverage.pricedRuns, lang),
              )}
            </p>
          ) : null}
          <p>
            {t.analytics.deepMarginCoverage(
              formatNumber(chart.coverage.pricedRuns, lang),
              formatNumber(chart.coverage.runs, lang),
            )}
            {chart.coverage.scans > 0
              ? ` · ${t.analytics.deepDemandScans(formatNumber(chart.coverage.scans, lang))}`
              : ''}
          </p>
        </div>
      }
    >
      {chart.source === 'unavailable' ? (
        <ChartEmpty title={t.analytics.noData} hint={t.analytics.deepMarginUnavailable} />
      ) : isEmpty ? (
        <ChartEmpty title={t.analytics.deepMarginEmpty} />
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="flex gap-2">
            <div className="flex w-12 shrink-0 flex-col justify-between text-right font-mono text-meta tabular-nums text-agentos-subtle">
              {ticks.map((tick) => (
                <span key={tick}>{formatMoney(tick, 'USD', lang)}</span>
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="h-[140px] w-full overflow-visible sm:h-[160px]"
                role="img"
                aria-label={t.analytics.deepMarginAria(ariaSummary)}
              >
                {GRID_LINES.map((y) => (
                  <line
                    key={y}
                    x1={0}
                    x2={100}
                    y1={y}
                    y2={y}
                    stroke="var(--agentos-line)"
                    strokeWidth={0.6}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {revenueArea && !hasOnlyCost ? (
                  <path d={revenueArea} fill="var(--agentos-up)" fillOpacity={0.08} />
                ) : null}

                {revenuePath ? (
                  <path
                    d={revenuePath}
                    fill="none"
                    stroke="var(--agentos-up)"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}

                {costPath ? (
                  <path
                    d={costPath}
                    fill="none"
                    stroke="var(--agentos-down)"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}
              </svg>

              <div className="mt-1 flex justify-between font-mono text-meta tabular-nums text-agentos-subtle">
                {xLabelIndexes.map((index) => (
                  <span key={dates[index]}>{formatMetricDate(dates[index] ?? '', lang)}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-meta">
            {marginLabel ? (
              <span
                className={cn(
                  'font-medium',
                  (marginPct ?? 0) >= 0 ? 'text-agentos-upText' : 'text-agentos-down',
                )}
              >
                {marginLabel}
              </span>
            ) : null}
            {hasOnlyCost ? (
              <span className="text-agentos-down">
                {t.analytics.deepMarginNoRevenue(formatMoney(chart.totals.costUsd, 'USD', lang))}
              </span>
            ) : null}
            {chart.unattributed.costUsd > 0 ? (
              <span className="text-agentos-subtle">
                {t.analytics.deepMarginUnattributed(
                  formatMoney(chart.unattributed.costUsd, 'USD', lang),
                )}
              </span>
            ) : null}
          </div>

          <div className="mt-3 border-t border-agentos-line pt-3">
            <p className="text-meta text-agentos-subtle">{t.analytics.deepMarginWhere}</p>
            {losses.length === 0 ? (
              <p className="mt-1 text-small text-agentos-graphite">{t.analytics.deepMarginNone}</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {losses.map((row) => (
                  <li key={row.id} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-small text-agentos-graphite">
                      {productLabel(row, lang)}
                    </span>
                    <span className="shrink-0 font-mono text-small tabular-nums text-agentos-down">
                      −{formatMoney(Math.abs(row.marginUsd), 'USD', lang)}
                      <span className="ml-1.5 text-meta text-agentos-subtle">
                        {row.marginPct === null
                          ? '—'
                          : formatPercent(Math.abs(row.marginPct), 0, lang)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </ChartFrame>
  );
}
