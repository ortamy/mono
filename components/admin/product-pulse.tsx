'use client';

import {
  ArrowRight,
  CircleAlert,
  HeartPulse,
  Inbox,
  RefreshCw,
  Target,
  Users,
  Wallet,
} from 'lucide-react';

import type { AdminMessages } from '@/lib/admin-i18n';
import {
  ACTIVE_ACCOUNTS_TARGET_PCT,
  CONVERSION_TARGET_PCT,
  MRR_TARGET_USD,
} from '@/lib/admin/health-config';
import type { AdminMetrics, HealthComponentId } from '@/lib/admin/metrics-types';
import { buildNextBestActions, type PulseSurface } from '@/lib/admin/pulse-actions';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { formatMoney, formatNumber, formatPercent, KpiCard, ProgressBar } from './metrics-ui';
import { Card } from './ui';

/**
 * «Пульс продукта» — верхний блок обзора.
 *
 * Оценка здоровья приходит готовой в `/api/admin/metrics` (детерминированно,
 * без LLM), а «Next Best Actions» собираются здесь же из тех же цифр по
 * правилам `lib/admin/pulse-actions.ts`. Поэтому блок не делает собственных
 * запросов: кнопка «Обновить пульс» перезагружает те же overview/metrics, что и
 * шапка админки.
 */

const RING_RADIUS = 42;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** «2 мин назад» — та же семантика, что в верхней шапке обзора. */
function timeAgo(iso: string, time: AdminMessages['time']): string {
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff) || diff < 0) return time.justNow;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return time.justNow;
  if (minutes < 60) return time.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return time.hoursAgo(hours);
  return time.daysAgo(Math.floor(hours / 24));
}

function bandClasses(band: AdminMetrics['health']['band']): string {
  switch (band) {
    case 'critical':
      return 'border-agentos-down-line bg-agentos-down-soft text-agentos-down';
    case 'watch':
      return 'border-agentos-line bg-agentos-soft text-agentos-graphite';
    case 'strong':
      return 'border-agentos-up-line bg-agentos-up-soft text-agentos-upText';
    case 'stable':
    default:
      return 'border-agentos-line bg-agentos-soft text-agentos-ink';
  }
}

function ringStroke(band: AdminMetrics['health']['band']): string {
  switch (band) {
    case 'critical':
      return 'var(--agentos-down)';
    case 'strong':
      return 'var(--agentos-up)';
    case 'watch':
      return 'var(--agentos-graphite)';
    case 'stable':
    default:
      return 'var(--agentos-ink)';
  }
}

function toneOf(score: number): 'ink' | 'up' | 'down' {
  if (score >= 80) return 'up';
  if (score < 40) return 'down';
  return 'ink';
}

export function ProductPulse({
  metrics,
  loading,
  error,
  refreshing,
  onRefresh,
  onNavigate,
}: {
  metrics: AdminMetrics | null;
  loading: boolean;
  error: string;
  refreshing: boolean;
  onRefresh: () => void;
  onNavigate: (surface: PulseSurface) => void;
}) {
  const { lang, t } = useAdminI18n();

  if (loading && !metrics) {
    return (
      <section aria-label={t.pulse.heading} aria-busy="true">
        <div className="h-6 w-44 animate-pulse rounded bg-agentos-soft" aria-hidden="true" />
        <div className="mt-4 grid gap-3 lg:grid-cols-12" aria-hidden="true">
          <div className="h-[300px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card lg:col-span-4" />
          <div className="grid grid-cols-2 gap-3 lg:col-span-8">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-[142px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
              />
            ))}
          </div>
        </div>
        <div
          className="mt-3 h-[240px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
          aria-hidden="true"
        />
      </section>
    );
  }

  if (!metrics) {
    if (!error) return null;
    return (
      <div
        role="status"
        className="flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft/60 px-4 py-3 text-[11.5px] leading-[1.55] text-agentos-muted"
      >
        <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t.errors.map(error)}
      </div>
    );
  }

  const health = metrics.health;
  const actions = buildNextBestActions(metrics);
  const band = t.pulse.bands[health.band];
  const signedDelta = (delta: number | null): string => {
    if (delta === null || !Number.isFinite(delta)) return '—';
    return `${delta > 0 ? '+' : ''}${formatPercent(delta, 0, lang)}`;
  };

  const componentEvidence = (id: HealthComponentId): string => {
    switch (id) {
      case 'revenue':
        return `${formatMoney(metrics.kpi.mrr.current, metrics.kpi.mrr.currency, lang)} / ${formatMoney(MRR_TARGET_USD, 'USD', lang)}`;
      case 'growth':
        return `${formatNumber(metrics.kpi.leads.current, lang)} · ${signedDelta(metrics.kpi.leads.deltaPct)}`;
      case 'conversion':
        return `${formatPercent(health.activePaidConversionPct, 1, lang)} / ${formatPercent(CONVERSION_TARGET_PCT, 0, lang)}`;
      case 'engagement':
        return `${formatPercent(health.activeRatioPct, 1, lang)} / ${formatPercent(ACTIVE_ACCOUNTS_TARGET_PCT, 0, lang)}`;
      case 'operations':
        return t.pulse.operationsEvidence(
          metrics.system.waitingNow,
          metrics.system.errors,
          metrics.warnings.length,
        );
    }
  };

  const handleOpen = (surface: PulseSurface) => {
    if (surface === 'overview') {
      document.getElementById('admin-attention')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    onNavigate(surface);
  };

  return (
    <section aria-labelledby="admin-pulse-heading" aria-busy={refreshing || loading}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <HeartPulse
              size={16}
              strokeWidth={1.8}
              aria-hidden="true"
              className="text-agentos-muted"
            />
            <h2
              id="admin-pulse-heading"
              className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
            >
              {t.pulse.heading}
            </h2>
          </div>
          <p className="mt-1 max-w-[680px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.pulse.subtitle}
          </p>
          <p className="mt-1 text-[10.5px] text-agentos-faint">
            {t.pulse.updated(timeAgo(metrics.generatedAt, t.time))}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]',
              metrics.storageMode === 'supabase'
                ? 'border-agentos-up-line bg-agentos-up-soft text-agentos-upText'
                : 'border-agentos-line bg-agentos-soft text-agentos-muted',
            )}
            title={
              metrics.storageMode === 'supabase'
                ? t.shell.storageSupabaseTitle
                : t.shell.storageFileTitle
            }
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                metrics.storageMode === 'supabase' ? 'bg-agentos-up' : 'bg-agentos-faint',
              )}
              aria-hidden="true"
            />
            {metrics.storageMode === 'supabase' ? t.shell.storageSupabase : t.shell.storageFile}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            <RefreshCw
              size={12}
              strokeWidth={1.8}
              aria-hidden="true"
              className={refreshing ? 'animate-spin' : undefined}
            />
            {t.pulse.refresh}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">
                {t.pulse.healthTitle}
              </p>
              <p className="mt-1 text-[13px] font-semibold text-agentos-ink">
                {t.pulse.bands[health.band]}
              </p>
            </div>
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
                bandClasses(health.band),
              )}
            >
              {band}
            </span>
          </div>

          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <div
              className="relative flex h-[112px] w-[112px] shrink-0 items-center justify-center"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={health.score}
              aria-label={`${t.pulse.healthTitle}: ${health.score} ${t.pulse.scoreSuffix}`}
            >
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--agentos-soft)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={ringStroke(health.band)}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${(health.score / 100) * RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[28px] font-semibold leading-none tabular-nums text-agentos-ink">
                  {health.score}
                </span>
                <span className="mt-1 text-[9.5px] leading-none text-agentos-subtle">
                  {t.pulse.scoreSuffix}
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              {health.components.map((component) => (
                <div key={component.id}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-agentos-ink">
                      {t.pulse.components[component.id]}
                    </span>
                    <span className="text-[10px] tabular-nums text-agentos-subtle">
                      {component.score}/100
                      {component.insufficientData ? ' ·' : ''}
                    </span>
                  </div>
                  <ProgressBar value={component.score} max={100} tone={toneOf(component.score)} />
                  <p className="mt-1 text-[10px] leading-[1.4] text-agentos-subtle">
                    {componentEvidence(component.id)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
            <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-agentos-muted">
              {t.pulse.metrics.expired(health.expiredAccounts)}
            </span>
            <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-agentos-muted">
              {t.pulse.metrics.expiring(health.expiringAccounts)}
            </span>
          </div>

          <details className="mt-3 rounded-agentos border border-agentos-line bg-agentos-bg px-3 py-2.5">
            <summary className="cursor-pointer text-[11px] font-medium text-agentos-muted marker:text-agentos-faint">
              {t.pulse.howCalculated}
            </summary>
            <div className="mt-2 space-y-1.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
              <p>{t.pulse.formula}</p>
              <ul className="space-y-0.5">
                {health.components.map((component) => (
                  <li key={component.id}>
                    {t.pulse.weightLine(
                      t.pulse.components[component.id],
                      component.weight,
                      component.score,
                    )}
                  </li>
                ))}
              </ul>
              <p>{t.pulse.targets}</p>
              {health.components.some((component) => component.insufficientData) && (
                <p>{t.pulse.insufficientData}</p>
              )}
            </div>
          </details>

          {health.lowConfidence && (
            <p
              role="status"
              className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-[1.5] text-agentos-muted"
            >
              <CircleAlert
                size={12}
                strokeWidth={1.8}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              {metrics.warnings.length > 0
                ? t.pulse.lowConfidenceWithWarnings(metrics.warnings.length)
                : t.pulse.lowConfidence}
            </p>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-3 lg:col-span-8">
          <KpiCard
            label={t.kpi.mrr}
            value={formatMoney(metrics.kpi.mrr.current, metrics.kpi.mrr.currency, lang)}
            delta={metrics.kpi.mrr.deltaPct}
            deltaLabel={t.kpi.toPrevMonth(
              formatMoney(metrics.kpi.mrr.previous, metrics.kpi.mrr.currency, lang),
            )}
            icon={Wallet}
          />
          <KpiCard
            label={t.pulse.metrics.billableClients}
            value={`${formatNumber(health.billablePaidClients, lang)} / ${formatNumber(health.paidTarget, lang)}`}
            icon={Users}
          >
            <ProgressBar
              value={health.billablePaidClients}
              max={health.paidTarget}
              label={t.kpi.paidGoal}
            />
            <p className="mt-1.5 text-[10.5px] text-agentos-subtle">
              {t.pulse.metrics.activeConversionHint(
                formatPercent(health.activePaidConversionPct, 1, lang),
              )}
            </p>
          </KpiCard>
          <KpiCard
            label={t.kpi.leads30}
            value={formatNumber(metrics.kpi.leads.current, lang)}
            delta={metrics.kpi.leads.deltaPct}
            deltaLabel={t.kpi.toPrev30}
            icon={Inbox}
          >
            {metrics.excludedDemoLeads > 0 && (
              <p className="text-[10px] leading-[1.4] text-agentos-subtle">
                {t.kpi.excludedDemoLeads(metrics.excludedDemoLeads)}
              </p>
            )}
          </KpiCard>
          <KpiCard
            label={t.pulse.metrics.activeConversion}
            value={formatPercent(health.activePaidConversionPct, 1, lang)}
            hint={t.pulse.metrics.activeConversionCount(
              health.billablePaidClients,
              health.totalAccounts,
            )}
            icon={Target}
          />
        </div>
      </div>

      <Card className="mt-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {t.pulse.actions.heading}
            </h3>
            <p className="mt-1 text-[11.5px] leading-[1.5] text-agentos-muted">
              {t.pulse.actions.subtitle}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] text-agentos-subtle">
            {t.pulse.actions.rulesNote}
          </span>
        </div>

        <ol className="mt-4 grid gap-3 lg:grid-cols-3">
          {actions.map((action, index) => (
            <li
              key={action.id}
              className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-4"
            >
              <div className="flex items-start gap-2">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-agentos-ink text-[10px] font-semibold text-white"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <h4 className="min-w-0 text-[12.5px] font-semibold leading-[1.4] text-agentos-ink">
                  {action.title}
                </h4>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="rounded-full border border-agentos-line bg-agentos-card px-2 py-0.5 text-[10px] text-agentos-muted">
                  {t.pulse.actions.effort}: {t.pulse.actions.effortLabels[action.effort]}
                </span>
                <span className="rounded-full border border-agentos-line bg-agentos-card px-2 py-0.5 text-[10px] text-agentos-muted">
                  {t.pulse.actions.confidence}:{' '}
                  {t.pulse.actions.confidenceLabels[action.confidence]}
                </span>
              </div>

              <dl className="mt-2.5 space-y-1.5 text-[11px] leading-[1.5] text-agentos-muted">
                <div>
                  <dt className="inline font-medium text-agentos-ink">{t.pulse.actions.why}: </dt>
                  <dd className="inline">{action.why}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-agentos-ink">{t.pulse.actions.impact}: </dt>
                  <dd className="inline">{action.impact}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-agentos-ink">{t.pulse.actions.success}: </dt>
                  <dd className="inline">{action.success}</dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => handleOpen(action.surface)}
                className="mt-auto inline-flex items-center gap-1 self-start pt-3 text-[11px] font-medium text-agentos-ink transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {t.pulse.actions.open}
                <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>

        <p className="mt-3 text-[10px] text-agentos-faint">{t.pulse.actions.ruOnlyNote}</p>
      </Card>
    </section>
  );
}
