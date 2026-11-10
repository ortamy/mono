'use client';

import { PieChart } from 'lucide-react';

import type { DemandByNicheChart } from '@/lib/admin/analytics-types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import { formatNumber, formatPercent } from '../metrics-ui';
import { ChartEmpty, ChartFrame } from './chart-frame';
import { chartSegmentColor } from './format';

/**
 * График 2 — «Спрос по нишам».
 *
 * Это единственный график, где данные не приходят из базы готовыми: ниша
 * выводится из домена эвристикой (`lib/analytics/niches.ts`). Поэтому:
 *   • «не определено» — полноценный сектор, а не выброшенные строки: иначе
 *     распределение выглядело бы увереннее, чем оно есть;
 *   • подпись карточки называет версию словаря;
 *   • проценты и числа в легенде важнее цвета: рэмп монохромный.
 *
 * SVG — только кольцо: `<circle>` с `stroke-dasharray`. Текст центра и легенда
 * живут в HTML, потому что в SVG с фиксированным `viewBox` кегль 11 превратился
 * бы в 8 px при сжатии до 148 px.
 */

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 64;
const STROKE = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface Segment {
  key: string;
  label: string;
  count: number;
  sharePct: number;
  color: string;
  muted: boolean;
}

function percentOf(count: number, total: number): number {
  if (!Number.isFinite(count) || !Number.isFinite(total) || total <= 0) return 0;
  return (count / total) * 100;
}

export function DemandByNicheChartCard({ chart, className }: { chart: DemandByNicheChart; className?: string }) {
  const { lang, t } = useAdminI18n();

  const restCount = chart.rest?.count ?? 0;
  const total = Math.max(1, chart.scans);

  const segments: Segment[] = chart.slices.map((slice, index) => ({
    key: slice.id,
    label: t.analytics.deepNiche[slice.id],
    count: slice.count,
    sharePct: slice.sharePct,
    color: slice.id === 'unknown' ? 'var(--agentos-muted)' : chartSegmentColor(index),
    muted: slice.id === 'unknown',
  }));

  if (restCount > 0) {
    segments.push({
      key: 'rest',
      label: t.analytics.deepDemandRest(formatNumber(restCount, lang)),
      count: restCount,
      sharePct: percentOf(restCount, total),
      color: 'var(--agentos-line)',
      muted: true,
    });
  }

  const ariaSummary = segments
    .map(
      (segment) =>
        `${segment.label}: ${formatPercent(segment.sharePct, 0, lang)} (${formatNumber(segment.count, lang)})`,
    )
    .join(', ');

  return (
    <ChartFrame
      className={className}
      title={t.analytics.deepDemandTitle}
      subtitle={t.analytics.deepDemandSubtitle}
      icon={PieChart}
      footnote={
        <div className="space-y-1">
          <p>{t.analytics.deepDemandHeuristic(chart.heuristicVersion)}</p>
          <p>
            {t.analytics.deepDemandScans(formatNumber(chart.scans, lang))} ·{' '}
            {t.analytics.deepDemandSites(formatNumber(chart.uniqueSites, lang))}
          </p>
        </div>
      }
    >
      {chart.source === 'unavailable' ? (
        <ChartEmpty title={t.analytics.noData} hint={t.analytics.deepDemandUnavailable} />
      ) : chart.source === 'empty' || chart.scans === 0 ? (
        <ChartEmpty title={t.analytics.deepDemandEmpty} hint={t.analytics.deepDemandEmptyHint} />
      ) : (
        <div className="flex flex-1 flex-col">
          {chart.source === 'sparse' ? (
            <p className="mb-3 rounded-control border border-agentos-line bg-agentos-bg px-2.5 py-1.5 text-meta leading-relaxed text-agentos-muted">
              {t.analytics.deepDemandSparse(formatNumber(chart.scans, lang))}
            </p>
          ) : null}

          <div className="relative mx-auto h-[148px] w-[148px] shrink-0" aria-hidden="true">
            <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" aria-hidden="true">
              {segments.map((segment, index) => {
                const length = Math.max(0.5, (segment.sharePct / 100) * CIRCUMFERENCE - 2);
                const offset = segments
                  .slice(0, index)
                  .reduce((sum, item) => sum + (item.sharePct / 100) * CIRCUMFERENCE, 0);
                const dash = `${length.toFixed(2)} ${(CIRCUMFERENCE - length).toFixed(2)}`;
                return (
                  <circle
                    key={segment.key}
                    cx={CENTER}
                    cy={CENTER}
                    r={RADIUS}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth={STROKE}
                    strokeDasharray={dash}
                    strokeDashoffset={(-offset).toFixed(2)}
                    transform={`rotate(-90 ${CENTER} ${CENTER})`}
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-h3 font-semibold leading-none tabular-nums text-agentos-ink">
                {formatNumber(chart.scans, lang)}
              </span>
              <span className="mt-0.5 text-meta text-agentos-subtle">
                {t.analytics.deepDemandScansShort}
              </span>
            </div>
          </div>

          <ul className="mt-4 space-y-1.5" aria-label={t.analytics.deepDemandAria(ariaSummary)}>
            {segments.map((segment) => (
              <li key={segment.key} className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn('h-1.5 w-1.5 shrink-0 rounded-full', segment.muted ? 'opacity-50' : '')}
                    style={{ backgroundColor: segment.color }}
                  />
                  <span className="truncate text-small text-agentos-graphite">{segment.label}</span>
                </span>
                <span className="shrink-0 font-mono text-meta tabular-nums text-agentos-muted">
                  {formatPercent(segment.sharePct, 0, lang)}
                  <span className="ml-1.5 text-agentos-subtle">{formatNumber(segment.count, lang)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartFrame>
  );
}
