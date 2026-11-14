'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  CircleAlert,
  Cpu,
  Eye,
  FileText,
  Gauge,
  Globe,
  Inbox,
  MessageSquareText,
  RefreshCw,
  Search,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';
import { DeepAnalyticsSection } from './charts/deep-analytics-section';
import { B2aDailyChart } from './charts/b2a-daily';

import type { AdminMetrics, SiteDevice, SiteMetricSummary } from '@/lib/admin/metrics-types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { B2aWidget } from './b2a-widget';
import { useAdminI18n } from './i18n';
import {
  DeltaBadge,
  DeltaLine,
  formatCompact,
  formatMoney,
  formatNumber,
  formatPercent,
  KpiCard,
  ProgressBar,
  Sparkline,
} from './metrics-ui';
import { Card } from './ui';

/**
 * Вкладка/страница «Аналитика».
 *
 * Верхний ряд — деньги и объём (MRR, платные, лиды, диалоги). Средний — динамика
 * регистраций и воронка с потерями на каждом шаге. Нижний — системные метрики:
 * LLM-токены/фолбэки, HITL, ошибки API, активность парсера и конверсия виджета.
 *
 * Подписи шагов воронки и часть warnings приходят с сервера по-русски: payload
 * не меняем, а переводим на рендере по известным строкам (lib/admin-i18n.ts).
 */

function formatDateTime(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(localeTag(lang), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tbilisi',
  }).format(date);
}

function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function AnalyticsPanel({
  metrics,
  loading,
  refreshing,
  error,
  onRefresh,
}: {
  metrics: AdminMetrics | null;
  loading: boolean;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const { t } = useAdminI18n();
  /**
   * Аудитория отчёта: люди (B2B) и агенты (B2A) покупают по-разному, поэтому
   * B2A-журнал x402 показывается отдельно. «Все» — обе картины.
   *
   * Состояние живёт в `?flow=`: ссылку на «Агенты» можно отправить себе или
   * открыть после перезагрузки. Начальное значение читаем в эффекте, чтобы
   * серверный рендер не зависел от `window`.
   */
  const [audience, setAudience] = useState<'all' | 'b2b' | 'b2a'>('all');
  const audienceOptions = [
    { id: 'all' as const, label: t.b2aWidget.audienceAll },
    { id: 'b2b' as const, label: t.b2aWidget.audienceB2b },
    { id: 'b2a' as const, label: t.b2aWidget.audienceB2a },
  ];

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('flow');
    // Читаем URL после монтирования, а не в initializer: иначе SSR и клиент
    // дали бы разную разметку при открытии ссылки с ?flow=b2a.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (value === 'b2b' || value === 'b2a') setAudience(value);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (audience === 'all') url.searchParams.delete('flow');
    else url.searchParams.set('flow', audience);
    window.history.replaceState(window.history.state, '', url);
  }, [audience]);

  return (
    <section aria-labelledby="admin-heading-analytics">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-analytics"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {t.analytics.heading}
          </h2>
          <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.analytics.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t.b2aWidget.audienceLabel}
            className="inline-flex items-center rounded-control border border-agentos-line bg-agentos-card p-0.5"
          >
            {audienceOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={audience === option.id}
                onClick={() => setAudience(option.id)}
                className={cn(
                  'rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  audience === option.id
                    ? 'bg-agentos-ink text-white'
                    : 'text-agentos-muted hover:text-agentos-ink',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
            )}
            {t.common.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.errors.map(error)}
        </div>
      )}

      {audience !== 'b2a' &&
        (loading && !metrics ? (
          <AnalyticsSkeleton />
        ) : metrics ? (
          <AnalyticsContent metrics={metrics} />
        ) : (
          <Card className="mt-4 px-6 py-14 text-center">
            <p className="text-[14px] font-medium text-agentos-ink">{t.analytics.emptyTitle}</p>
            <p className="mx-auto mt-1.5 max-w-[420px] text-[12.5px] leading-[1.6] text-agentos-muted">
              {t.analytics.emptyText}
            </p>
          </Card>
        ))}

      {/* B2A: только агентские платежи. В режиме «Все» — под B2B-аналитикой. */}
      {audience !== 'b2b' && (
        <div className={audience === 'all' ? 'mt-8' : 'mt-4'}>
          <B2aWidget b2a={metrics?.b2a ?? null} loading={loading && !metrics} />
          {metrics && metrics.b2a.source === 'supabase' && (
            <div className="mt-4">
              <B2aDailyChart points={metrics.b2a.daily} />
            </div>
          )}
        </div>
      )}

      {loading && metrics && (
        <p className="mt-4 inline-flex items-center gap-2 text-[11.5px] text-agentos-subtle">
          <ThinkingOrb state="working" size={20} label="Загрузка" />
          {t.analytics.updating}
        </p>
      )}
    </section>
  );
}

function AnalyticsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-[132px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
          />
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="h-[260px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card" />
        <div className="h-[260px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card" />
      </div>
      {/* Скелетон секции «Деньги и спрос»: высота та же, что у карточек, чтобы
          при загрузке страница не прыгала. */}
      <div className="mt-8 grid gap-4 lg:grid-cols-12">
        <div className="h-[300px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card lg:col-span-7" />
        <div className="h-[300px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card lg:col-span-5" />
        <div className="h-[280px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card lg:col-span-12" />
      </div>
    </div>
  );
}

function AnalyticsContent({ metrics }: { metrics: AdminMetrics }) {
  const { lang, t } = useAdminI18n();

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label={t.kpi.mrr}
          value={formatMoney(metrics.kpi.mrr.current, metrics.kpi.mrr.currency, lang)}
          delta={metrics.kpi.mrr.deltaPct}
          deltaLabel={t.kpi.toPrevMonth(formatMoney(metrics.kpi.mrr.previous, metrics.kpi.mrr.currency, lang))}
          icon={Wallet}
        />
        <KpiCard
          label={t.kpi.paidClients}
          value={`${formatNumber(metrics.kpi.paidClients.current, lang)} / ${formatNumber(metrics.kpi.paidClients.target, lang)}`}
          icon={Users}
        >
          <ProgressBar
            value={metrics.kpi.paidClients.current}
            max={metrics.kpi.paidClients.target}
            label={t.kpi.paidGoal}
          />
          <p className="mt-1.5 text-[10.5px] text-agentos-subtle">
            {t.analytics.conversionFreeToPaid(formatPercent(metrics.kpi.paidClients.conversionPct, 1, lang))}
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
          label={t.kpi.dialogs30}
          value={formatNumber(metrics.kpi.dialogs.current, lang)}
          delta={metrics.kpi.dialogs.deltaPct}
          deltaLabel={t.kpi.toPrev30}
          icon={MessageSquareText}
        >
          <Sparkline
            points={metrics.series.dialogs}
            label={t.analytics.dialogsSparkline}
            compact
          />
        </KpiCard>
      </div>

      <SiteTrafficSection site={metrics.site} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.registrationsTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.registrationsSubtitle}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-1 text-[10.5px] tabular-nums text-agentos-muted">
              <Activity size={11} strokeWidth={1.8} aria-hidden="true" />
              {formatNumber(metrics.kpi.registrations.current, lang)}
            </span>
          </div>

          <div className="mt-3">
            <Sparkline points={metrics.series.registrations} label={t.analytics.registrationsSparkline} />
          </div>

          <div className="mt-3 border-t border-agentos-line pt-3">
            <DeltaLine block={metrics.kpi.registrations} label={t.analytics.registrationsDelta} />
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.funnelTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.funnelSubtitle}
              </p>
            </div>
            <BarChart3 size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <ol className="mt-4 space-y-3.5">
            {metrics.funnel.map((step, index) => {
              const width = Math.max(2, Math.min(100, step.sharePct));
              const previous = index > 0 ? metrics.funnel[index - 1] : null;
              const stepLabel = t.metricLabels.funnel(step.label);
              return (
                <li key={step.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-agentos-line text-[9px] tabular-nums text-agentos-subtle">
                        {index + 1}
                      </span>
                      <span className="truncate text-[12px] font-medium text-agentos-graphite">
                        {stepLabel}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-agentos-subtle">
                      {formatNumber(step.count, lang)}{' '}
                      <span className="text-agentos-faint">
                        · {formatPercent(step.sharePct, 0, lang)}
                      </span>
                    </span>
                  </div>

                  <div className="ml-6 mt-1.5 h-1.5 overflow-hidden rounded-full bg-agentos-soft">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        index === 0 ? 'bg-agentos-ink' : 'bg-agentos-graphite',
                      )}
                      style={{ width: `${width}%` }}
                    />
                  </div>

                  <p className="ml-6 mt-1 text-[10px] text-agentos-subtle">
                    {step.lossPct === null ? (
                      t.analytics.funnelStart
                    ) : step.lossPct === 0 ? (
                      t.analytics.funnelNoLoss
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <span className="text-agentos-down">
                          −{formatPercent(step.lossPct, 1, lang)}
                        </span>
                        {previous ? t.analytics.funnelToStep(t.metricLabels.funnel(previous.label)) : ''}
                      </span>
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.widgetTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.widgetSubtitle}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-1 text-[10.5px] tabular-nums text-agentos-muted">
              <Gauge size={11} strokeWidth={1.8} aria-hidden="true" />
              {metrics.widget.source === 'file'
                ? t.analytics.noData
                : formatPercent(metrics.widget.conversionPct, 1, lang)}
            </span>
          </div>

          {metrics.widget.source === 'file' && (
            <p className="mt-2 rounded-control border border-agentos-line bg-agentos-soft/60 px-2.5 py-1.5 text-[10.5px] leading-[1.5] text-agentos-muted">
              {t.analytics.widgetTableNoteBefore}
              <code className="font-mono text-[10px]">{t.analytics.widgetTableNoteCode}</code>
              {t.analytics.widgetTableNoteAfter}
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <WidgetStep label={t.analytics.widgetOpens} value={metrics.widget.opens} percent={100} active />
            <WidgetStep
              label={t.analytics.widgetMessages}
              value={metrics.widget.messages}
              percent={metrics.widget.opens > 0 ? (metrics.widget.messages / metrics.widget.opens) * 100 : 0}
            />
            <WidgetStep
              label={t.analytics.widgetForms}
              value={metrics.widget.bookingStarted}
              percent={metrics.widget.opens > 0 ? (metrics.widget.bookingStarted / metrics.widget.opens) * 100 : 0}
            />
            <WidgetStep
              label={metrics.widget.source === 'file' ? t.analytics.widgetBookingsTotal : t.analytics.widgetBookings}
              value={metrics.widget.bookingCompleted}
              percent={metrics.widget.source === 'file' ? 0 : metrics.widget.conversionPct}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            {metrics.widget.source === 'file' ? (
              <span>
                {t.analytics.widgetPercentNoteBefore}
                <code className="font-mono text-[10px]">{t.analytics.widgetPercentNoteCode}</code>
                {t.analytics.widgetPercentNoteAfter}
              </span>
            ) : (
              <>
                <span>
                  {t.analytics.openToBooking}{' '}
                  <strong className="font-medium text-agentos-ink">
                    {formatPercent(metrics.widget.conversionPct, 1, lang)}
                  </strong>
                </span>
                <span>
                  {t.analytics.formToBooking}{' '}
                  <strong className="font-medium text-agentos-ink">
                    {formatPercent(metrics.widget.startedToCompletedPct, 1, lang)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.llmTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.llmSubtitle}
              </p>
            </div>
            <Cpu size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <MiniStat label={t.analytics.llmRequests} value={formatNumber(metrics.system.llmRequests, lang)} />
            <MiniStat label={t.analytics.llmTokens} value={formatCompact(metrics.system.totalTokens, lang)} />
            <MiniStat label={t.analytics.llmFallbacks} value={formatNumber(metrics.system.fallbacks, lang)} tone="warning" />
            <MiniStat
              label={t.analytics.llmErrors}
              value={formatNumber(metrics.system.errors, lang)}
              tone={metrics.system.errors > 0 ? 'danger' : 'neutral'}
            />
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 text-[10.5px] text-agentos-subtle">
              <span>{t.analytics.promptCompletion}</span>
              <span className="tabular-nums">
                {formatCompact(metrics.system.promptTokens, lang)} / {formatCompact(metrics.system.completionTokens, lang)}
              </span>
            </div>
            <TokenBar
              prompt={metrics.system.promptTokens}
              completion={metrics.system.completionTokens}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            <span>
              {t.analytics.hitl30}{' '}
              <strong className="font-medium text-agentos-ink">
                {formatNumber(metrics.system.hitlEscalations, lang)}
              </strong>
            </span>
            <span>
              {t.analytics.waitingNow}{' '}
              <strong className="font-medium text-agentos-ink">
                {formatNumber(metrics.system.waitingNow, lang)}
              </strong>
            </span>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.parserTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.parserSubtitle}
              </p>
            </div>
            <Search size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <MiniStat label={t.analytics.parserSites} value={formatNumber(metrics.parser.sitesChecked, lang)} />
            <MiniStat label={t.analytics.parserWidgets} value={formatNumber(metrics.parser.widgetsFound, lang)} />
            <MiniStat label={t.analytics.parserScans} value={formatNumber(metrics.parser.scans, lang)} />
          </div>

          {metrics.parser.byWidget.length > 0 && (
            <div className="mt-4">
              <p className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                {t.analytics.parserByWidget}
              </p>
              <ul className="mt-2 space-y-2">
                {metrics.parser.byWidget.map((item) => {
                  const max = Math.max(...metrics.parser.byWidget.map((row) => row.count), 1);
                  return (
                    <li key={item.widget}>
                      <div className="flex items-baseline justify-between gap-2 text-[11px]">
                        <span className="truncate text-agentos-graphite">{item.widget}</span>
                        <span className="shrink-0 tabular-nums text-agentos-subtle">{item.count}</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-agentos-soft">
                        <div
                          className="h-full rounded-full bg-agentos-ink"
                          style={{ width: `${Math.max(4, (item.count / max) * 100)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {metrics.parser.recent.length > 0 && (
            <div className="mt-4 border-t border-agentos-line pt-3">
              <p className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                {t.analytics.parserRecent}
              </p>
              <ul className="mt-2 space-y-1.5">
                {metrics.parser.recent.slice(0, 4).map((finding) => (
                  <li
                    key={`${finding.url}\u0000${finding.widget}`}
                    className="flex items-center justify-between gap-3"
                  >
                    <a
                      href={finding.url}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 truncate text-[11.5px] text-agentos-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      {shortUrl(finding.url)}
                    </a>
                    <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-[10px] text-agentos-graphite">
                      {finding.widget}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.errorsTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.errorsSubtitle}
              </p>
            </div>
            <span className="tabular-nums text-[11px] text-agentos-subtle">
              {metrics.system.recentErrors.length}
            </span>
          </div>

          {metrics.system.recentErrors.length === 0 ? (
            <div className="flex items-center gap-2 px-5 py-8 text-[12px] text-agentos-muted sm:px-6">
              <Zap size={14} strokeWidth={1.8} className="text-agentos-upText" aria-hidden="true" />
              {t.analytics.errorsNone}
            </div>
          ) : (
            <div className="max-h-[300px] overflow-y-auto">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-agentos-card">
                  <tr className="border-b border-agentos-line text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">{t.analytics.thTime}</th>
                    <th scope="col" className="px-2 py-2 font-medium">{t.analytics.thSource}</th>
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">{t.analytics.thError}</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.system.recentErrors.map((error) => (
                    <tr key={error.id} className="border-b border-agentos-line/60 last:border-b-0">
                      <td className="whitespace-nowrap px-5 py-2 text-[10.5px] tabular-nums text-agentos-subtle sm:px-6">
                        {formatDateTime(error.at, lang)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-[10.5px] text-agentos-graphite">
                        {error.source}
                      </td>
                      <td className="px-5 py-2 text-[10.5px] leading-[1.45] text-agentos-muted sm:px-6">
                        <span className="line-clamp-2">{error.message}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Деньги и спрос: три графика внизу страницы. Отдельная секция, потому что
          это другой вопрос, чем «сколько мы зарабатываем вообще» в KPI выше. */}
      {metrics.analytics ? <DeepAnalyticsSection analytics={metrics.analytics} /> : null}

      {metrics.warnings.length > 0 && (
        <Card className="mt-4 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-agentos-subtle" aria-hidden="true" />
            <div>
              <p className="text-[11.5px] font-medium text-agentos-graphite">{t.analytics.warningsTitle}</p>
              <ul className="mt-1 space-y-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {metrics.warnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>· {t.metricLabels.warning(warning)}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[10.5px] text-agentos-subtle">
        <span className="inline-flex items-center gap-1.5">
          <Bot size={11} strokeWidth={1.8} aria-hidden="true" />
          {t.analytics.snapshot(formatDateTime(metrics.generatedAt, lang), metrics.rangeDays)}
        </span>
      </div>
    </>
  );
}

/**
 * Трафик самого сайта: просмотры, источники и страницы.
 *
 * Стоит сразу под рядом KPI и до воронки: это вход воронки — сколько людей
 * вообще пришло и откуда. Данные приходят тем же /api/admin/metrics, отдельного
 * запроса нет, внешних счётчиков тоже.
 *
 * Состояние «счётчика нет» (`source === 'unavailable'`) — не нули, а одна
 * честная строка с номером миграции: пустой график читался бы как «на сайте
 * никто не был».
 */
function SiteTrafficSection({ site }: { site: SiteMetricSummary }) {
  const { lang, t } = useAdminI18n();

  if (site.source === 'unavailable') {
    return (
      <Card className="mt-4 px-5 py-4 sm:px-6">
        <p className="text-[11.5px] leading-[1.55] text-agentos-muted">
          {t.analytics.siteTableNoteBefore}
          <code className="font-mono text-[10.5px]">{t.analytics.siteTableNoteCode}</code>
          {t.analytics.siteTableNoteAfter}
        </p>
      </Card>
    );
  }

  const deviceLabels: Record<SiteDevice, string> = {
    mobile: t.analytics.siteDeviceMobile,
    desktop: t.analytics.siteDeviceDesktop,
    tablet: t.analytics.siteDeviceTablet,
  };
  const shareOfViews = (count: number): number =>
    site.totalViews > 0 ? (count / site.totalViews) * 100 : 0;
  const maxSource = Math.max(...site.sources.map((entry) => entry.count), 1);
  const maxPath = Math.max(...site.paths.map((entry) => entry.count), 1);

  return (
    <>
      <Card className="mt-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {t.analytics.siteViewsTitle}
            </h3>
            <p className="mt-0.5 text-[11.5px] text-agentos-muted">
              {t.analytics.siteViewsSubtitle}
            </p>
          </div>
          <Eye size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
        </div>

        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-[26px] font-semibold leading-none tracking-[-1px] tabular-nums text-agentos-ink">
            {formatNumber(site.totalViews, lang)}
          </p>
          <DeltaBadge delta={site.deltaPct} emptyLabel={t.analytics.siteViewsEmpty} />
          <span className="text-[10.5px] text-agentos-subtle">
            {t.analytics.siteViewsDeltaLabel}
          </span>
        </div>

        <div className="mt-3">
          <Sparkline points={site.series} label={t.analytics.siteViewsSparkline} />
        </div>

        {site.totalViews > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            {site.devices.map((device) => (
              <span key={device.id}>
                {deviceLabels[device.id]}{' '}
                <strong className="font-medium tabular-nums text-agentos-ink">
                  {formatPercent(shareOfViews(device.count), 0, lang)}
                </strong>
              </span>
            ))}
          </div>
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.siteSourcesTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.siteSourcesSubtitle}
              </p>
            </div>
            <Globe size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          {site.sources.length === 0 ? (
            <p className="mt-3 text-[11.5px] leading-[1.55] text-agentos-subtle">
              {t.analytics.siteSourcesEmpty}
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {site.sources.map((source) => (
                <li key={source.id}>
                  <div className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span className="truncate text-agentos-graphite">
                      {t.analytics.siteSourceName(source.id)}
                    </span>
                    <span className="shrink-0 tabular-nums text-agentos-subtle">
                      {formatNumber(source.count, lang)} · {formatPercent(shareOfViews(source.count), 0, lang)}
                    </span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-agentos-soft">
                    <div
                      className="h-full rounded-full bg-agentos-ink"
                      style={{ width: `${Math.max(4, (source.count / maxSource) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {site.restSources > 0 && (
            <p className="mt-3 text-[10px] text-agentos-subtle">
              {t.analytics.siteSourcesRest(
                formatNumber(site.restSources, lang),
                formatNumber(site.restSourceViews, lang),
              )}
            </p>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                {t.analytics.sitePathsTitle}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                {t.analytics.sitePathsSubtitle}
              </p>
            </div>
            <FileText size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          {site.paths.length === 0 ? (
            <p className="mt-3 text-[11.5px] leading-[1.55] text-agentos-subtle">
              {t.analytics.sitePathsEmpty}
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {site.paths.map((page) => (
                <li key={page.id}>
                  <div className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span className="truncate text-agentos-graphite" title={page.id}>
                      {page.id}
                    </span>
                    <span className="shrink-0 tabular-nums text-agentos-subtle">
                      {formatNumber(page.count, lang)}
                    </span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-agentos-soft">
                    <div
                      className="h-full rounded-full bg-agentos-graphite"
                      style={{ width: `${Math.max(4, (page.count / maxPath) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function WidgetStep({
  label,
  value,
  percent,
  active = false,
}: {
  label: string;
  value: number;
  percent: number;
  active?: boolean;
}) {
  const { lang } = useAdminI18n();
  const width = Math.max(4, Math.min(100, percent));
  return (
    <div>
      <p className="text-[10px] text-agentos-subtle">{label}</p>
      <p className="mt-0.5 text-[18px] font-semibold leading-none tabular-nums text-agentos-ink">
        {formatNumber(value, lang)}
      </p>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-agentos-soft">
        <div
          className={cn('h-full rounded-full', active ? 'bg-agentos-ink' : 'bg-agentos-graphite')}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  tone?: 'neutral' | 'warning' | 'danger';
}) {
  return (
    <div className="rounded-[7px] border border-agentos-line bg-agentos-bg px-2.5 py-2">
      <p className="text-[9.5px] uppercase tracking-[0.08em] text-agentos-subtle">{label}</p>
      <p
        className={cn(
          'mt-1 text-[16px] font-semibold leading-none tabular-nums',
          tone === 'danger'
            ? 'text-agentos-down'
            : tone === 'warning'
              ? 'text-agentos-graphite'
              : 'text-agentos-ink',
        )}
      >
        {value}
      </p>
    </div>
  );
}

function TokenBar({ prompt, completion }: { prompt: number; completion: number }) {
  const total = prompt + completion;
  const promptPct = total > 0 ? (prompt / total) * 100 : 0;

  return (
    <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-agentos-soft">
      <div className="h-full bg-agentos-ink" style={{ width: `${promptPct}%` }} />
      <div className="h-full flex-1 bg-agentos-up/70" />
    </div>
  );
}
