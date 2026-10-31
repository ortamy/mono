'use client';

import { Activity, Timer, TrendingUp } from 'lucide-react';

import { ENTERPRISE_AGENTS } from '@/lib/enterprise-dashboard-mock';
import type { Account } from '@/lib/accounts/types';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';

/**
 * «Агенты» — список агентов конкретного клиента.
 *
 * Пока данные моковые (`lib/enterprise-dashboard-mock.ts`): консоль и этот
 * список показывают один и тот же набор агентов, поэтому переход между
 * вкладками не меняет картину. Честная плашка о моке — внизу.
 */
export function EnterpriseAgentsPanel({ account }: { account: Account | null }) {
  const { t, lang } = useDashboardI18n();
  const copy = t.enterprise.agents;
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const company = account?.clinicName?.trim() || t.nav.accountFallback;

  return (
    <div className="space-y-4">
      <p className="text-[12px] leading-[1.6] text-agentos-muted">{company}</p>

      <div className="grid gap-3 lg:grid-cols-2">
        {ENTERPRISE_AGENTS.map((agent) => (
          <Card key={agent.slug} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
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
                  <h2 className="truncate text-[14px] font-semibold text-agentos-ink">{agent.name}</h2>
                </div>
                <p className="mt-1 text-[12px] leading-[1.6] text-agentos-muted">{copy.roles[agent.slug]}</p>
              </div>
              <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                {copy.status[agent.status]}
              </span>
            </div>

            <div className="mt-3">
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <Eyebrow>{copy.load}</Eyebrow>
                <span className="tabular-nums text-agentos-ink">{agent.loadPct}%</span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
                <div
                  className={cn(
                    'h-full rounded-full',
                    agent.status === 'waiting' ? 'bg-agentos-warn' : 'bg-agentos-ink',
                  )}
                  style={{ width: `${Math.min(Math.max(agent.loadPct, 0), 100)}%` }}
                />
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-agentos-line pt-3">
              <div className="min-w-0">
                <dt className="flex items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                  <Activity size={11} strokeWidth={1.7} aria-hidden="true" />
                  {copy.tasks}
                </dt>
                <dd className="mt-1 text-[13px] font-medium tabular-nums text-agentos-ink">
                  {number.format(agent.tasksToday)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="flex items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                  <TrendingUp size={11} strokeWidth={1.7} aria-hidden="true" />
                  {copy.success}
                </dt>
                <dd className="mt-1 text-[13px] font-medium tabular-nums text-agentos-ink">{agent.successPct}%</dd>
              </div>
              <div className="min-w-0">
                <dt className="flex items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                  <Timer size={11} strokeWidth={1.7} aria-hidden="true" />
                  {copy.lastRun}
                </dt>
                <dd className="mt-1 text-[13px] font-medium tabular-nums text-agentos-ink">{agent.lastRun}</dd>
              </div>
            </dl>
          </Card>
        ))}
      </div>

      <p className="text-[11px] leading-[1.6] text-agentos-subtle">{t.enterprise.mockNote}</p>
    </div>
  );
}
