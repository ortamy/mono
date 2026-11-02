'use client';

import { ArrowUpRight, Network, ShieldCheck, Target, Zap } from 'lucide-react';

import type { Account } from '@/lib/accounts/types';
import type { DashboardViewId } from '@/lib/dashboard-mock';
import { dashboardScopeOf } from '@/lib/dashboard-scope';
import { cn } from '@/lib/utils';
import { useDashboardI18n } from './i18n';
import { Card, Eyebrow } from './ui';
import { useDashboardOverview } from './use-dashboard-overview';

/**
 * Обзор Mid-Market-кабинета (Agent OS).
 *
 * Первый экран отвечает на три вопроса оператора: что ждёт моего решения,
 * работают ли агенты и что они поймали. Никаких моков: числа идут из
 * `/api/dashboard/overview` по своему аккаунту, пустое состояние честное.
 */
export function MidMarketOverviewPanel({
  account,
  onNavigate,
}: {
  account: Account | null;
  onNavigate: (tab: DashboardViewId) => void;
}) {
  const { t, lang } = useDashboardI18n();
  const copy = t.midmarket.overview;
  const { state, reload } = useDashboardOverview();
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const company = account?.clinicName?.trim() || t.nav.accountFallback;

  /**
   * Скоуп аккаунта. HR-демо не покупает «Результаты» клиники: записи, заявки и
   * спасённые диалоги консьержа у него всегда нулевые. Вкладка скрыта в
   * `dashboard-shell`, поэтому её плитка и кнопка убираются здесь же — иначе
   * навигация вела бы в скрытый экран и молча возвращала на «Обзор».
   */
  const scope = dashboardScopeOf(account);
  const hideOutcomes = scope.hiddenTabs.includes('outcomes');

  const data = state.status === 'ready' ? state.data : null;
  const outcomes = data ? data.bookings + data.leads : null;
  const metrics = [
    {
      id: 'approvals',
      icon: ShieldCheck,
      label: copy.pendingApprovals,
      value: data ? number.format(data.approvalsPending) : '—',
      action: 'approvals' as const,
    },
    {
      id: 'agents',
      icon: Network,
      label: copy.activeAgents,
      value: data ? `${data.agents.running}/${data.agents.total}` : '—',
      action: 'agents' as const,
    },
    {
      id: 'executed',
      icon: Zap,
      label: copy.executed,
      value: data ? number.format(data.actionsExecuted) : '—',
      action: 'approvals' as const,
    },
    {
      id: 'outcomes',
      icon: Target,
      label: copy.outcomes,
      value: outcomes === null ? '—' : number.format(outcomes),
      action: 'outcomes' as const,
    },
  ];

  /**
   * Плитки под скоуп. Колонок ровно столько, сколько плиток: три в четырёх-
   * колоночной сетке оставляли бы пустую ячейку справа и читались как сбой.
   */
  const visibleMetrics = hideOutcomes
    ? metrics.filter((metric) => metric.id !== 'outcomes')
    : metrics;
  const metricsGrid = cn(
    'grid gap-3 sm:grid-cols-2',
    visibleMetrics.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4',
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Eyebrow>{copy.kicker}</Eyebrow>
          <p className="mt-1 text-[13px] leading-[1.6] text-agentos-muted">{company}</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('approvals')}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-[12px] font-medium',
            'bg-agentos-ink text-agentos-inverseInk transition-opacity duration-150 hover:opacity-85',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
          )}
        >
          {copy.openApprovals}
          <ArrowUpRight size={14} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>

      {state.status === 'loading' ? (
        <div className={metricsGrid}>
          {visibleMetrics.map((metric) => (
            <Card key={metric.id} className="h-[118px] animate-pulse bg-agentos-soft/40">
              {null}
            </Card>
          ))}
        </div>
      ) : state.status === 'error' ? (
        <Card className="p-4" >
          <p className="text-[12px] leading-[1.6] text-agentos-muted">{copy.error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-flex items-center rounded-control border border-agentos-line px-2.5 py-1.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {t.midmarket.approvals.retry}
          </button>
        </Card>
      ) : (
        <>
          <div className={metricsGrid}>
            {visibleMetrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <button
                  key={metric.id}
                  type="button"
                  onClick={() => onNavigate(metric.action)}
                  className={cn(
                    'group rounded-agentos border border-agentos-line bg-agentos-card p-4 text-left transition-colors',
                    'hover:border-agentos-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">
                      {metric.label}
                    </span>
                    <Icon size={14} strokeWidth={1.7} aria-hidden="true" className="text-agentos-subtle" />
                  </span>
                  <span className="mt-2 block text-[26px] font-semibold leading-none tabular-nums tracking-[-1px] text-agentos-ink">
                    {metric.value}
                  </span>
                  <span className="mt-2 inline-flex items-center gap-1 text-[10.5px] text-agentos-subtle transition-colors group-hover:text-agentos-ink">
                    {t.nav[metric.action]}
                    <ArrowUpRight size={11} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-agentos-ink">
                {data && data.approvalsPending > 0
                  ? copy.approvalsBadge(data.approvalsPending)
                  : copy.emptyApprovals}
              </p>
              <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-muted">{copy.hint}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!hideOutcomes && (
                <button
                  type="button"
                  onClick={() => onNavigate('outcomes')}
                  className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {copy.openOutcomes}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('agents')}
                className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {copy.openAgents}
              </button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
