'use client';

import { ArrowUpRight } from 'lucide-react';

import {
  ENTERPRISE_AGENTS,
  ENTERPRISE_OVERVIEW,
} from '@/lib/enterprise-dashboard-mock';
import type { Account } from '@/lib/accounts/types';
import type { DashboardViewId } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';

/**
 * Обзор enterprise-кабинета: только высокоуровневые метрики.
 *
 * Отдельно от SMB-обзора (`overview-panel.tsx`), потому что у enterprise нет
 * ни пробного лимита, ни скрипта установки виджета — это другой продукт.
 * Цифры — мок до подключения агентов (плашка `enterprise.mockNote` внизу).
 */
export function EnterpriseOverviewPanel({
  account,
  onNavigate,
}: {
  account: Account | null;
  onNavigate: (tab: DashboardViewId) => void;
}) {
  const { t, lang } = useDashboardI18n();
  const copy = t.enterprise.overview;
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const company = account?.clinicName?.trim() || t.nav.accountFallback;

  const metrics = [
    { id: 'tasks', label: copy.metrics.tasks, value: number.format(ENTERPRISE_OVERVIEW.tasksToday) },
    { id: 'approvals', label: copy.metrics.approvals, value: number.format(ENTERPRISE_OVERVIEW.approvalsPending) },
    {
      id: 'agents',
      label: copy.metrics.agents,
      value: `${ENTERPRISE_OVERVIEW.agentsActive}/${ENTERPRISE_OVERVIEW.agentsTotal}`,
    },
    { id: 'automations', label: copy.metrics.automations, value: number.format(ENTERPRISE_OVERVIEW.automationsRun) },
    { id: 'uptime', label: copy.metrics.uptime, value: `${ENTERPRISE_OVERVIEW.uptimePct}%` },
    { id: 'p95', label: copy.metrics.p95, value: `${ENTERPRISE_OVERVIEW.p95Ms} ms` },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map((metric) => (
          <Card key={metric.id} className="p-4">
            <Eyebrow>{metric.label}</Eyebrow>
            <p className="mt-2 text-[28px] font-semibold leading-none tabular-nums tracking-[-1px] text-agentos-ink">
              {metric.value}
            </p>
          </Card>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[14px] font-semibold leading-tight tracking-[-0.2px] text-agentos-ink">
              {copy.agentsTitle}
            </h2>
            <span className="text-[11px] text-agentos-subtle">{company}</span>
          </div>
          <p className="mt-1 text-[12px] leading-[1.6] text-agentos-muted">{copy.agentsText}</p>

          <ul className="mt-3 divide-y divide-agentos-line">
            {ENTERPRISE_AGENTS.map((agent) => {
              const status = t.enterprise.agents.status[agent.status];
              const role = t.enterprise.agents.roles[agent.slug];

              return (
                <li key={agent.slug} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        agent.status === 'active'
                          ? 'bg-agentos-up'
                          : agent.status === 'waiting'
                            ? 'bg-agentos-warn'
                            : 'bg-agentos-faint',
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] font-medium text-agentos-ink">{agent.name}</span>
                      <span className="block truncate text-[11px] text-agentos-subtle">{role}</span>
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] uppercase tracking-[0.1em] text-agentos-muted">{status}</span>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="flex flex-col justify-between p-4">
          <div>
            <Eyebrow>{t.nav['control-plane']}</Eyebrow>
            <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">
              {copy.hoursSaved(ENTERPRISE_OVERVIEW.hoursSaved)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('control-plane')}
            className={cn(
              'mt-4 inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-3 text-[12px] font-medium',
              'bg-agentos-ink text-agentos-inverseInk transition-opacity duration-150 hover:opacity-85',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
            )}
          >
            {copy.openConsole}
            <ArrowUpRight size={14} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </Card>
      </div>

      <p className="text-[11px] leading-[1.6] text-agentos-subtle">{t.enterprise.mockNote}</p>
    </div>
  );
}
