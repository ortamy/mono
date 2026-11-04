'use client';

import { useId } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { DailyMetricPoint, MetricBlock } from '@/lib/admin/metrics-types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Общие элементы дашборда: KPI-карточка, дельта, прогресс-бар и sparkline.
 * Один визуальный язык для /admin и /admin/analytics.
 *
 * Форматтеры принимают необязательный язык: «1 234,5» в русской версии и
 * «1,234.5» в английской получаются из одного вызова, а не из ручной замены
 * запятой на точку на каждом экране. Вызов без языка оставляет прежний
 * русский формат, поэтому серверные вызовы не меняются.
 */

export function formatNumber(value: number, lang: Language = 'ru'): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat(localeTag(lang), { maximumFractionDigits: 0 }).format(value);
}

export function formatCompact(value: number, lang: Language = 'ru'): string {
  if (!Number.isFinite(value)) return '0';
  const decimal = lang === 'en' ? '.' : ',';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.', decimal)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1).replace('.', decimal)}k`;
  return formatNumber(value, lang);
}

export function formatMoney(value: number, currency = 'USD', lang: Language = 'ru'): string {
  const formatted = formatNumber(value, lang);
  return currency === 'USD' ? `$${formatted}` : `${formatted} ${currency}`;
}

export function formatPercent(value: number, digits = 1, lang: Language = 'ru'): string {
  if (!Number.isFinite(value)) return '0%';
  const decimal = lang === 'en' ? '.' : ',';
  return `${value.toFixed(digits).replace('.', decimal)}%`;
}

export function formatMetricDate(dateKey: string, lang: Language = 'ru'): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  return lang === 'en'
    ? `${dateKey.slice(5, 7)}/${dateKey.slice(8, 10)}`
    : `${dateKey.slice(8, 10)}.${dateKey.slice(5, 7)}`;
}

export function DeltaBadge({
  delta,
  emptyLabel,
}: {
  delta: number | null;
  emptyLabel?: string;
}) {
  const { lang, t } = useAdminI18n();

  if (delta === null || !Number.isFinite(delta)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-[10px] text-agentos-subtle">
        <Minus size={10} strokeWidth={2} aria-hidden="true" />
        {emptyLabel ?? t.metricsUi.noBase}
      </span>
    );
  }

  if (Math.abs(delta) < 0.05) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-[10px] text-agentos-subtle">
        <Minus size={10} strokeWidth={2} aria-hidden="true" />
        0%
      </span>
    );
  }

  const positive = delta > 0;
  const Icon = positive ? ArrowUpRight : ArrowDownRight;
  const percent = formatPercent(Math.abs(delta), 1, lang);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium tabular-nums',
        positive
          ? 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText'
          : 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down',
      )}
      title={positive ? t.metricsUi.deltaUp(percent) : t.metricsUi.deltaDown(percent)}
    >
      <Icon size={10} strokeWidth={2.2} aria-hidden="true" />
      {positive ? '+' : '−'}
      {percent}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  delta,
  deltaLabel,
  icon: Icon,
  children,
}: {
  label: string;
  value: string;
  hint?: string;
  delta?: number | null;
  deltaLabel?: string;
  icon?: LucideIcon;
  children?: React.ReactNode;
}) {
  return (
    <Card className="flex min-h-[130px] flex-col px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">{label}</p>
        {Icon && (
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-subtle"
            aria-hidden="true"
          >
            <Icon size={13} strokeWidth={1.8} />
          </span>
        )}
      </div>

      <p className="mt-2 text-[26px] font-semibold leading-none tracking-[-1px] tabular-nums text-agentos-ink">
        {value}
      </p>

      {(delta !== undefined || hint) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {delta !== undefined && <DeltaBadge delta={delta} />}
          <span className="text-[10.5px] leading-tight text-agentos-subtle">
            {deltaLabel || hint}
          </span>
        </div>
      )}

      {children && <div className="mt-auto pt-2.5">{children}</div>}
    </Card>
  );
}

export function ProgressBar({
  value,
  max,
  tone = 'ink',
  label,
}: {
  value: number;
  max: number;
  tone?: 'ink' | 'up' | 'down';
  label?: string;
}) {
  const { lang } = useAdminI18n();
  const safeMax = max > 0 ? max : 1;
  const percent = Math.max(0, Math.min(100, (value / safeMax) * 100));

  return (
    <div>
      {label && (
        <div className="mb-1 flex items-baseline justify-between gap-2 text-[10.5px] text-agentos-subtle">
          <span>{label}</span>
          <span className="tabular-nums">
            {formatNumber(value, lang)} / {formatNumber(max, lang)}
          </span>
        </div>
      )}
      <div
        className="h-1.5 overflow-hidden rounded-full bg-agentos-soft"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={value}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-300',
            tone === 'up' ? 'bg-agentos-up' : tone === 'down' ? 'bg-agentos-down' : 'bg-agentos-ink',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export function Sparkline({
  points,
  label,
  tone = 'ink',
  compact = false,
}: {
  points: readonly DailyMetricPoint[];
  label: string;
  tone?: 'ink' | 'up' | 'down';
  compact?: boolean;
}) {
  const { lang, t } = useAdminI18n();
  const gradientId = useId().replace(/:/g, '');
  const values = points.map((point) => point.value);
  const max = Math.max(...values, 1);
  const sample = points.length;

  const coords = points.map((point, index) => {
    const x = sample <= 1 ? 50 : (index / (sample - 1)) * 100;
    const y = 92 - (point.value / max) * 78;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const line = coords.length > 0 ? `M ${coords.join(' L ')}` : 'M 0,92 L 100,92';
  const area = `${line} L 100,96 L 0,96 Z`;
  const stroke = tone === 'up' ? 'var(--agentos-up)' : tone === 'down' ? 'var(--agentos-down)' : 'var(--agentos-ink)';
  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;

  return (
    <div>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={compact ? 'h-11 w-full overflow-visible' : 'h-[92px] w-full overflow-visible'}
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={`spark-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.16" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>

        {[24, 55, 86].map((y) => (
          <line
            key={y}
            x1="0"
            x2="100"
            y1={y}
            y2={y}
            stroke="var(--agentos-line)"
            strokeWidth="0.6"
            vectorEffect="non-scaling-stroke"
          />
        ))}

        <path d={area} fill={`url(#spark-${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {!compact && (
        <div className="mt-1 flex items-center justify-between text-[10px] tabular-nums text-agentos-subtle">
          <span>{first ? formatMetricDate(first, lang) : '—'}</span>
          <span>{t.metricsUi.peak(formatNumber(max === 1 && values.every((value) => value === 0) ? 0 : max, lang))}</span>
          <span>{last ? formatMetricDate(last, lang) : '—'}</span>
        </div>
      )}
    </div>
  );
}

export function DeltaLine({ block, label }: { block: MetricBlock; label?: string }) {
  const { lang, t } = useAdminI18n();

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <DeltaBadge delta={block.deltaPct} />
      <span className="text-[10.5px] text-agentos-subtle">
        {label ?? t.metricsUi.vsPrev}: {formatNumber(block.previous, lang)}
      </span>
    </div>
  );
}
