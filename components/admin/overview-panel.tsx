'use client';

import { CheckCircle2, CircleAlert, MessagesSquare } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import type { AdminMetrics } from '@/lib/admin/metrics-types';
import type { PulseSurface } from '@/lib/admin/pulse-actions';
import { type AdminOverview, type AdminWaitingSession } from '@/lib/admin/types';
import type { AdminMessages } from '@/lib/admin-i18n';
import { cn } from '@/lib/utils';
import { B2aWidget } from './b2a-widget';
import { HitlActions } from './hitl-actions';
import { useAdminI18n } from './i18n';
import { ProductPulse } from './product-pulse';
import { Card } from './ui';

/**
 * Обзор «Требует внимания».
 *
 * Первый экран админки отвечает не на «сколько у нас клиентов», а на «что
 * сделать сегодня»: новые регистрации, упёршиеся в лимит, выключенные виджеты
 * и очередь HITL. Карточки не дублируют таблицу клиентов — они ведут в неё
 * или сразу открывают активацию тарифа.
 */

/**
 * Вкладки, куда уводит навигация из обзора.
 *
 * Набор шире карточек внимания: «Пульс продукта» ведёт в свои разделы, поэтому
 * панель объявляет вкладки сама, не завися от полного списка в dashboard.
 */
type OverviewTab =
  | 'clients'
  | 'leads'
  | 'analytics'
  | 'tasks'
  | 'actions'
  | 'agents'
  | 'notifications';

/** Навигация из карточек пульса: подмножество вкладок админки. */
type OverviewNavigate = (tab: OverviewTab | PulseSurface) => void;

function timeAgo(iso: string, time: AdminMessages['time']): string {
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff) || diff < 0) return time.justNow;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return time.justNow;
  if (minutes < 60) return time.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return time.hoursAgo(hours);
  const days = Math.floor(hours / 24);
  return time.daysAgo(days);
}

function AttentionCard({
  icon: Icon,
  title,
  hint,
  count,
  tone,
  children,
  empty,
}: {
  icon: typeof MessagesSquare;
  title: string;
  hint: string;
  count: number;
  tone: 'neutral' | 'warning' | 'danger';
  children: React.ReactNode;
  empty: string;
}) {
  return (
    <Card className="flex min-h-[190px] flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-control border',
              tone === 'danger'
                ? 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down'
                : tone === 'warning'
                  ? 'border-agentos-line bg-agentos-soft text-agentos-graphite'
                  : 'border-agentos-line bg-agentos-bg text-agentos-muted',
            )}
            aria-hidden="true"
          >
            <Icon size={15} strokeWidth={1.8} />
          </span>
          <div>
            <h3 className="text-[13px] font-semibold tracking-[-0.2px] text-agentos-ink">{title}</h3>
            <p className="mt-0.5 text-[10.5px] leading-[1.4] text-agentos-subtle">{hint}</p>
          </div>
        </div>
        <span
          className={cn(
            'inline-flex min-w-7 items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums',
            count > 0 ? 'border-agentos-line bg-agentos-bg text-agentos-ink' : 'border-agentos-line bg-agentos-card text-agentos-subtle',
          )}
        >
          {count}
        </span>
      </div>

      <div className="mt-4 flex-1">
        {count === 0 ? (
          <p className="pt-2 text-[12px] leading-[1.55] text-agentos-subtle">{empty}</p>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}

export function OverviewPanel({
  overview,
  metrics,
  metricsLoading,
  metricsError,
  loading,
  refreshing,
  error,
  onRefresh,
  onNavigate,
}: {
  overview: AdminOverview | null;
  metrics: AdminMetrics | null;
  metricsLoading: boolean;
  metricsError: string;
  loading: boolean;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
  onNavigate: OverviewNavigate;
}) {
  const { t } = useAdminI18n();
  const waitingSessions: AdminWaitingSession[] = overview?.waitingSessions ?? [];
  /**
   * Счётчик «требует внимания»: очередь HITL и отказы x402 за сутки. Отказы
   * считаем сигналом, только если журнал прочитан: `source: 'unavailable'` —
   * это «данных нет», а не «сбоев нет».
   */
  const failed24h = metrics?.b2a.source === 'supabase' ? metrics.b2a.failed24h : 0;
  const attentionCount = waitingSessions.length + (failed24h > 0 ? 1 : 0);

  return (
    <section aria-labelledby="admin-heading-overview">
      <ProductPulse
        metrics={metrics}
        loading={metricsLoading}
        error={metricsError}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onNavigate={onNavigate}
      />

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-3 py-2.5 text-[12px] leading-normal text-agentos-down"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.errors.map(error)}
        </div>
      )}

      {overview?.storageMode === 'file' && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft/70 px-3 py-2.5 text-[11px] leading-normal text-agentos-muted"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {t.overview.fileNoticeBefore}
            <code className="font-mono text-[11px]">{t.overview.fileNoticeCode}</code>
            {t.overview.fileNoticeAfter}
          </span>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2
            id="admin-heading-overview"
            className="text-[15px] font-semibold tracking-tight text-agentos-ink"
          >
            {t.overview.heading}
          </h2>
          <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-card px-1.5 py-0.5 text-[10px] tabular-nums text-agentos-muted">
            {attentionCount}
          </span>
          {overview && (
            <span className="truncate text-[10px] text-agentos-faint">
              {t.overview.updated(timeAgo(overview.generatedAt, t.time))}
            </span>
          )}
        </div>
      </div>

      {loading && !overview ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-[190px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
            />
          ))}
        </div>
      ) : (
        <>
          {attentionCount === 0 && overview && (
            <div className="mt-3 flex items-center gap-2 rounded-agentos border border-agentos-up/30 bg-agentos-up/5 px-3 py-2 text-[11px] text-agentos-upText">
              <CheckCircle2 size={14} strokeWidth={1.8} aria-hidden="true" />
              {t.overview.allCalm}
            </div>
          )}

          <div id="admin-attention" className="mt-3 grid gap-3 sm:grid-cols-2">
            <AttentionCard
              icon={MessagesSquare}
              title={t.overview.waitingManager.title}
              hint={t.overview.waitingManager.hint}
              count={waitingSessions.length}
              tone="warning"
              empty={t.overview.waitingManager.empty}
            >
              <ul className="space-y-0">
                {waitingSessions.slice(0, 4).map((session) => (
                  <li
                    key={session.sessionId}
                    className="border-t border-agentos-line/70 py-2 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-[12px] font-medium text-agentos-ink">
                        {session.clientName?.trim() || session.apiKey}
                      </p>
                      <span className="shrink-0 text-[10px] text-agentos-subtle">
                        {timeAgo(session.updatedAt, t.time)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-[1.45] text-agentos-subtle">
                      {session.lastUserMessage?.trim() || session.reason || t.overview.visitorWaiting}
                    </p>
                    <HitlActions session={session} onChanged={onRefresh} />
                  </li>
                ))}
              </ul>
            </AttentionCard>

            {/* B2A: агентские платежи x402 из того же `/api/admin/metrics`, что и
                остальной обзор. Виджет не делает отдельного запроса — цифры не
                расходятся с «Аналитикой». */}
            <B2aWidget
              b2a={metrics?.b2a ?? null}
              loading={metricsLoading}
              onOpenPayments={() => onNavigate('payments')}
            />
          </div>
        </>
      )}

      {loading && overview && (
        <p className="mt-3 inline-flex items-center gap-2 text-[11px] text-agentos-subtle">
          <ThinkingOrb state="working" size={20} label="Загрузка" />
          {t.overview.updating}
        </p>
      )}
    </section>
  );
}