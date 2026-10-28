'use client';

import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Gauge,
  Inbox,
  Loader2,
  MessagesSquare,
  RefreshCw,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';

import type { AdminMetrics } from '@/lib/admin/metrics-types';
import {
  type AdminAccountRow,
  type AdminOverview,
  type AdminWaitingSession,
  type PaidPlan,
} from '@/lib/admin/types';
import type { AdminMessages } from '@/lib/admin-i18n';
import { cn } from '@/lib/utils';
import ActivatePlanDialog from './activate-plan-dialog';
import { HitlActions } from './hitl-actions';
import { useAdminI18n } from './i18n';
import { formatMoney, formatNumber, formatPercent, KpiCard, ProgressBar } from './metrics-ui';
import { Card } from './ui';

/**
 * Обзор «Требует внимания».
 *
 * Первый экран админки отвечает не на «сколько у нас клиентов», а на «что
 * сделать сегодня»: новые регистрации, упёршиеся в лимит, выключенные виджеты
 * и очередь HITL. Карточки не дублируют таблицу клиентов — они ведут в неё
 * или сразу открывают активацию тарифа.
 */

type OverviewTab = 'clients' | 'leads' | 'analytics';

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

/**
 * Аккаунт появился за последние сутки.
 *
 * `Date.now()` живёт в обычной функции, а не в теле компонента: правило
 * react-hooks/purity запрещает нечистые вызовы прямо на рендере.
 */
function isRecentAccount(iso: string): boolean {
  const created = Date.parse(iso);
  if (!Number.isFinite(created)) return false;
  return Date.now() - created <= 24 * 60 * 60 * 1000;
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
  icon: typeof UserPlus;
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
              'flex h-8 w-8 items-center justify-center rounded-[6px] border',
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

function AccountLine({ account, extra }: { account: AdminAccountRow; extra?: React.ReactNode }) {
  const { t } = useAdminI18n();

  return (
    <li className="flex items-start justify-between gap-3 border-t border-agentos-line/70 py-2 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <p className="truncate text-[12px] font-medium text-agentos-ink">{account.email}</p>
        <p className="mt-0.5 truncate text-[10.5px] text-agentos-subtle">
          {account.clinicName.trim() || t.overview.clinicNotSet} · {timeAgo(account.createdAt, t.time)}
        </p>
      </div>
      {extra}
    </li>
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
  onNavigate: (tab: OverviewTab) => void;
}) {
  const { t } = useAdminI18n();
  const accounts = overview?.accounts ?? [];
  const newAccounts = accounts.filter((account) => isRecentAccount(account.createdAt));
  const limitAccounts = accounts.filter((account) => account.status === 'limit');
  const disabledAccounts = accounts.filter((account) => account.status === 'disabled');
  const waitingSessions: AdminWaitingSession[] = overview?.waitingSessions ?? [];
  const attentionCount =
    newAccounts.length + limitAccounts.length + disabledAccounts.length + waitingSessions.length;
  const planNames = [t.plans.free, t.plans.start, t.plans.growth, t.plans.enterprise].join(' / ');

  function handleActivated(_plan: PaidPlan, _telegram?: { ok: boolean; error?: string }) {
    onRefresh();
  }

  return (
    <section aria-labelledby="admin-heading-overview">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2
              id="admin-heading-overview"
              className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
            >
              {t.overview.heading}
            </h2>
            <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-card px-2 py-0.5 text-[10.5px] tabular-nums text-agentos-muted">
              {attentionCount}
            </span>
          </div>
          <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.overview.subtitle}
          </p>
          {overview && (
            <p className="mt-1 text-[10.5px] text-agentos-faint">
              {t.overview.updated(timeAgo(overview.generatedAt, t.time))}
            </p>
          )}
        </div>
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
          {t.common.refresh}
        </button>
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

      {overview?.storageMode === 'file' && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft/70 px-4 py-3 text-[11.5px] leading-[1.55] text-agentos-muted"
        >
          <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {t.overview.fileNoticeBefore}
            <code className="font-mono text-[11px]">{t.overview.fileNoticeCode}</code>
            {t.overview.fileNoticeAfter}
          </span>
        </div>
      )}

      <OverviewKpis metrics={metrics} loading={metricsLoading} error={metricsError} />

      {loading && !overview ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2" aria-hidden="true">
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
            <div className="mt-4 flex items-center gap-2 rounded-agentos border border-agentos-up/30 bg-agentos-up/5 px-4 py-3 text-[12px] text-agentos-upText">
              <CheckCircle2 size={15} strokeWidth={1.8} aria-hidden="true" />
              {t.overview.allCalm}
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <AttentionCard
              icon={UserPlus}
              title={t.overview.newRegistrations.title}
              hint={t.overview.newRegistrations.hint}
              count={newAccounts.length}
              tone="neutral"
              empty={t.overview.newRegistrations.empty}
            >
              <ul className="space-y-0">
                {newAccounts.slice(0, 4).map((account) => (
                  <AccountLine key={account.id} account={account} />
                ))}
              </ul>
              {newAccounts.length > 4 && (
                <button
                  type="button"
                  onClick={() => onNavigate('clients')}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {t.overview.moreInClients(newAccounts.length - 4)}
                  <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}
            </AttentionCard>

            <AttentionCard
              icon={Gauge}
              title={t.overview.limitAccounts.title}
              hint={t.overview.limitAccounts.hint}
              count={limitAccounts.length}
              tone="danger"
              empty={t.overview.limitAccounts.empty}
            >
              <ul className="space-y-0">
                {limitAccounts.slice(0, 4).map((account) => (
                  <AccountLine
                    key={account.id}
                    account={account}
                    extra={
                      <div className="shrink-0">
                        <ActivatePlanDialog account={account} onActivated={handleActivated} />
                      </div>
                    }
                  />
                ))}
              </ul>
            </AttentionCard>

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

            <AttentionCard
              icon={CircleAlert}
              title={t.overview.widgetDisabled.title}
              hint={t.overview.widgetDisabled.hint}
              count={disabledAccounts.length}
              tone="warning"
              empty={t.overview.widgetDisabled.empty}
            >
              <ul className="space-y-0">
                {disabledAccounts.slice(0, 4).map((account) => (
                  <AccountLine key={account.id} account={account} />
                ))}
              </ul>
            </AttentionCard>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[11.5px] text-agentos-muted">
            <span>{t.overview.plansLine(planNames)}</span>
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="inline-flex items-center gap-1 font-medium text-agentos-ink transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {t.overview.allClients}
              <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {loading && overview && (
        <p className="mt-4 inline-flex items-center gap-2 text-[11.5px] text-agentos-subtle">
          <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          {t.overview.updating}
        </p>
      )}
    </section>
  );
}

/**
 * Верхний ряд главной админки: деньги и объём за 30 дней.
 *
 * Раньше здесь были только счётчики из overview (всего клиентов / платных /
 * лидов за 24 ч). Теперь те же цифры, что на /admin/analytics, чтобы главная
 * отвечала на «как дела» без перехода на вкладку.
 */
function OverviewKpis({
  metrics,
  loading,
  error,
}: {
  metrics: AdminMetrics | null;
  loading: boolean;
  error: string;
}) {
  const { lang, t } = useAdminI18n();

  if (loading && !metrics) {
    return (
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-[132px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
          />
        ))}
      </div>
    );
  }

  if (!metrics) {
    if (!error) return null;
    return (
      <div
        role="status"
        className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft/60 px-4 py-3 text-[11.5px] leading-[1.55] text-agentos-muted"
      >
        <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t.errors.map(error)}
      </div>
    );
  }

  return (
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
          {t.kpi.freeToPaid(formatPercent(metrics.kpi.paidClients.conversionPct, 1, lang))}
        </p>
      </KpiCard>
      <KpiCard
        label={t.kpi.leads30}
        value={formatNumber(metrics.kpi.leads.current, lang)}
        delta={metrics.kpi.leads.deltaPct}
        deltaLabel={t.kpi.toPrev30}
        icon={Inbox}
      />
      <KpiCard
        label={t.kpi.dialogs30}
        value={formatNumber(metrics.kpi.dialogs.current, lang)}
        delta={metrics.kpi.dialogs.deltaPct}
        deltaLabel={t.kpi.toPrev30}
        icon={MessagesSquare}
      />
    </div>
  );
}
