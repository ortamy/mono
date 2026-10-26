'use client';

import {
  Activity,
  BarChart3,
  Bot,
  CircleAlert,
  Cpu,
  Database,
  Gauge,
  Inbox,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';

import type { AdminMetrics } from '@/lib/admin/metrics-types';
import { cn } from '@/lib/utils';
import {
  DeltaLine,
  formatCompact,
  formatGel,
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
 */

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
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
  return (
    <section aria-labelledby="admin-heading-analytics">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-analytics"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            Аналитика
          </h2>
          <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
            Внутренние метрики из Supabase: деньги, воронка, диалоги, HITL и системные события.
            Без внешних счётчиков.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {metrics && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
              <Database size={11} strokeWidth={1.8} aria-hidden="true" />
              {metrics.storageMode === 'supabase' ? 'Supabase' : 'Файловый fallback'}
            </span>
          )}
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
            Обновить
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </div>
      )}

      {loading && !metrics ? (
        <AnalyticsSkeleton />
      ) : metrics ? (
        <AnalyticsContent metrics={metrics} />
      ) : (
        <Card className="mt-4 px-6 py-14 text-center">
          <p className="text-[14px] font-medium text-agentos-ink">Метрик пока нет</p>
          <p className="mx-auto mt-1.5 max-w-[420px] text-[12.5px] leading-[1.6] text-agentos-muted">
            API вернул пустой ответ. Проверьте, что сайт запущен на серверной версии, а миграция
            003 выполнена в Supabase.
          </p>
        </Card>
      )}

      {loading && metrics && (
        <p className="mt-4 inline-flex items-center gap-2 text-[11.5px] text-agentos-subtle">
          <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          Обновляем метрики…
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
    </div>
  );
}

function AnalyticsContent({ metrics }: { metrics: AdminMetrics }) {
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="MRR"
          value={formatGel(metrics.kpi.mrr.current, metrics.kpi.mrr.currency)}
          delta={metrics.kpi.mrr.deltaPct}
          deltaLabel={`к прошлому месяцу · ${formatGel(metrics.kpi.mrr.previous, metrics.kpi.mrr.currency)}`}
          icon={Wallet}
        />
        <KpiCard
          label="Платные клиенты"
          value={`${formatNumber(metrics.kpi.paidClients.current)} / ${formatNumber(metrics.kpi.paidClients.target)}`}
          icon={Users}
        >
          <ProgressBar
            value={metrics.kpi.paidClients.current}
            max={metrics.kpi.paidClients.target}
            label="Цель 10 клиентов"
          />
          <p className="mt-1.5 text-[10.5px] text-agentos-subtle">
            Конверсия Free→Paid: {formatPercent(metrics.kpi.paidClients.conversionPct)}
          </p>
        </KpiCard>
        <KpiCard
          label="Лиды за 30 дней"
          value={formatNumber(metrics.kpi.leads.current)}
          delta={metrics.kpi.leads.deltaPct}
          deltaLabel="к прошлым 30 дням"
          icon={Inbox}
        />
        <KpiCard
          label="Диалоги за 30 дней"
          value={formatNumber(metrics.kpi.dialogs.current)}
          delta={metrics.kpi.dialogs.deltaPct}
          deltaLabel="к прошлым 30 дням"
          icon={MessageSquareText}
        >
          <Sparkline
            points={metrics.series.dialogs}
            label="Динамика диалогов за 30 дней"
            compact
          />
        </KpiCard>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                Регистрации
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                Новые аккаунты за последние 30 дней
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-1 text-[10.5px] tabular-nums text-agentos-muted">
              <Activity size={11} strokeWidth={1.8} aria-hidden="true" />
              {formatNumber(metrics.kpi.registrations.current)}
            </span>
          </div>

          <div className="mt-3">
            <Sparkline points={metrics.series.registrations} label="График регистраций за 30 дней" />
          </div>

          <div className="mt-3 border-t border-agentos-line pt-3">
            <DeltaLine block={metrics.kpi.registrations} label="в прошлых 30 днях" />
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                Воронка
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                Регистрация → база знаний → первый диалог → оплата
              </p>
            </div>
            <BarChart3 size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <ol className="mt-4 space-y-3.5">
            {metrics.funnel.map((step, index) => {
              const width = Math.max(2, Math.min(100, step.sharePct));
              const previous = index > 0 ? metrics.funnel[index - 1] : null;
              return (
                <li key={step.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-agentos-line text-[9px] tabular-nums text-agentos-subtle">
                        {index + 1}
                      </span>
                      <span className="truncate text-[12px] font-medium text-agentos-graphite">
                        {step.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-agentos-subtle">
                      {formatNumber(step.count)}{' '}
                      <span className="text-agentos-faint">
                        · {formatPercent(step.sharePct, 0)}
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
                      'начало воронки'
                    ) : step.lossPct === 0 ? (
                      'потерь нет'
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <span className="text-agentos-down">−{formatPercent(step.lossPct)}</span>
                        {previous ? `к шагу «${previous.label}»` : ''}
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
                Конверсия виджета
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                Открытие → сообщение → форма → заявка
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-1 text-[10.5px] tabular-nums text-agentos-muted">
              <Gauge size={11} strokeWidth={1.8} aria-hidden="true" />
              {metrics.widget.source === 'file' ? 'нет данных' : formatPercent(metrics.widget.conversionPct)}
            </span>
          </div>

          {metrics.widget.source === 'file' && (
            <p className="mt-2 rounded-[6px] border border-agentos-line bg-agentos-soft/60 px-2.5 py-1.5 text-[10.5px] leading-[1.5] text-agentos-muted">
              Таблица <code className="font-mono text-[10px]">widget_events</code> ещё не создана —
              показан файловый счётчик. Выполните миграцию 007.
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <WidgetStep label="Открытия" value={metrics.widget.opens} percent={100} active />
            <WidgetStep
              label="Сообщения"
              value={metrics.widget.messages}
              percent={metrics.widget.opens > 0 ? (metrics.widget.messages / metrics.widget.opens) * 100 : 0}
            />
            <WidgetStep
              label="Формы"
              value={metrics.widget.bookingStarted}
              percent={metrics.widget.opens > 0 ? (metrics.widget.bookingStarted / metrics.widget.opens) * 100 : 0}
            />
            <WidgetStep
              label={metrics.widget.source === 'file' ? 'Заявки (накоп.)' : 'Заявки'}
              value={metrics.widget.bookingCompleted}
              percent={metrics.widget.source === 'file' ? 0 : metrics.widget.conversionPct}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            {metrics.widget.source === 'file' ? (
              <span>
                Проценты появятся после миграции <code className="font-mono text-[10px]">007_analytics.sql</code>:
                старый файловый счётчик накопительный и не делит открытия по периодам.
              </span>
            ) : (
              <>
                <span>
                  Из открытия в заявку:{' '}
                  <strong className="font-medium text-agentos-ink">
                    {formatPercent(metrics.widget.conversionPct)}
                  </strong>
                </span>
                <span>
                  Из формы в заявку:{' '}
                  <strong className="font-medium text-agentos-ink">
                    {formatPercent(metrics.widget.startedToCompletedPct)}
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
                LLM и HITL
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                Запросы к модели, токены и эскалации менеджеру
              </p>
            </div>
            <Cpu size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <MiniStat label="Запросов" value={formatNumber(metrics.system.llmRequests)} />
            <MiniStat label="Токенов" value={formatCompact(metrics.system.totalTokens)} />
            <MiniStat label="Фолбэков 402" value={formatNumber(metrics.system.fallbacks)} tone="warning" />
            <MiniStat label="Ошибок API" value={formatNumber(metrics.system.errors)} tone={metrics.system.errors > 0 ? 'danger' : 'neutral'} />
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 text-[10.5px] text-agentos-subtle">
              <span>prompt / completion</span>
              <span className="tabular-nums">
                {formatCompact(metrics.system.promptTokens)} / {formatCompact(metrics.system.completionTokens)}
              </span>
            </div>
            <TokenBar
              prompt={metrics.system.promptTokens}
              completion={metrics.system.completionTokens}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line pt-3 text-[10.5px] text-agentos-subtle">
            <span>
              HITL за 30 дней: <strong className="font-medium text-agentos-ink">{formatNumber(metrics.system.hitlEscalations)}</strong>
            </span>
            <span>
              Ждут сейчас: <strong className="font-medium text-agentos-ink">{formatNumber(metrics.system.waitingNow)}</strong>
            </span>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
                Активность парсера
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                Проверено сайтов и найдено чужих виджетов
              </p>
            </div>
            <Search size={15} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <MiniStat label="Сайтов" value={formatNumber(metrics.parser.sitesChecked)} />
            <MiniStat label="Виджетов" value={formatNumber(metrics.parser.widgetsFound)} />
            <MiniStat label="Сканов" value={formatNumber(metrics.parser.scans)} />
          </div>

          {metrics.parser.byWidget.length > 0 && (
            <div className="mt-4">
              <p className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                По типам виджетов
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
                Последние находки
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
                Последние ошибки API
              </h3>
              <p className="mt-0.5 text-[11.5px] text-agentos-muted">
                LLM и системные сбои из журнала admin_actions
              </p>
            </div>
            <span className="tabular-nums text-[11px] text-agentos-subtle">
              {metrics.system.recentErrors.length}
            </span>
          </div>

          {metrics.system.recentErrors.length === 0 ? (
            <div className="flex items-center gap-2 px-5 py-8 text-[12px] text-agentos-muted sm:px-6">
              <Zap size={14} strokeWidth={1.8} className="text-agentos-upText" aria-hidden="true" />
              Ошибок за период нет.
            </div>
          ) : (
            <div className="max-h-[300px] overflow-y-auto">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-agentos-card">
                  <tr className="border-b border-agentos-line text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">Время</th>
                    <th scope="col" className="px-2 py-2 font-medium">Источник</th>
                    <th scope="col" className="px-5 py-2 font-medium sm:px-6">Ошибка</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.system.recentErrors.map((error) => (
                    <tr key={error.id} className="border-b border-agentos-line/60 last:border-b-0">
                      <td className="whitespace-nowrap px-5 py-2 text-[10.5px] tabular-nums text-agentos-subtle sm:px-6">
                        {formatDateTime(error.at)}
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

      {metrics.warnings.length > 0 && (
        <Card className="mt-4 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-agentos-subtle" aria-hidden="true" />
            <div>
              <p className="text-[11.5px] font-medium text-agentos-graphite">Что стоит знать</p>
              <ul className="mt-1 space-y-0.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
                {metrics.warnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>· {warning}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[10.5px] text-agentos-subtle">
        <span className="inline-flex items-center gap-1.5">
          <Bot size={11} strokeWidth={1.8} aria-hidden="true" />
          Снимок: {formatDateTime(metrics.generatedAt)} · период {metrics.rangeDays} дней
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Database size={11} strokeWidth={1.8} aria-hidden="true" />
          {metrics.storageMode === 'supabase' ? 'Данные из Supabase' : 'Часть данных из файлов'}
        </span>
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
  const width = Math.max(4, Math.min(100, percent));
  return (
    <div>
      <p className="text-[10px] text-agentos-subtle">{label}</p>
      <p className="mt-0.5 text-[18px] font-semibold leading-none tabular-nums text-agentos-ink">
        {formatNumber(value)}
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
