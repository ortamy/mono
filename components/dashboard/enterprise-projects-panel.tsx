'use client';

import { CalendarClock, Wallet } from 'lucide-react';

import { ENTERPRISE_PROJECTS } from '@/lib/enterprise-dashboard-mock';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';

/**
 * «Проекты и ретейнеры» — если у клиента идёт кастомная разработка.
 *
 * Пункт сайдбара называется коротко «Проекты»: правило UI запрещает подписи
 * кнопок длиннее двух слов (`docs/ui/RULES.md` §1), а «Projects & Retainers» —
 * три. Полное название живёт в заголовке панели и ничего не теряет.
 */
export function EnterpriseProjectsPanel() {
  const { t, lang } = useDashboardI18n();
  const copy = t.enterprise.projects;
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-2">
        {ENTERPRISE_PROJECTS.map((project) => {
          const copyOfProject = copy.names[project.id];

          return (
            <Card key={project.id} className="p-4">
              <div className="min-w-0">
                <Eyebrow>{copy.phases[project.phase]}</Eyebrow>
                <h2 className="mt-1.5 text-[14px] font-semibold leading-tight tracking-[-0.2px] text-agentos-ink">
                  {copyOfProject.name}
                </h2>
              </div>

              <p className="mt-2 text-[12px] leading-[1.6] text-agentos-muted">{copyOfProject.scope}</p>

              <div className="mt-3">
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="text-agentos-subtle">{copy.progress}</span>
                  <span className="tabular-nums text-agentos-ink">{project.progressPct}%</span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
                  <div
                    className={cn('h-full rounded-full', project.phase === 'live' ? 'bg-agentos-up' : 'bg-agentos-ink')}
                    style={{ width: `${Math.min(Math.max(project.progressPct, 0), 100)}%` }}
                  />
                </div>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-agentos-line pt-3">
                <div className="min-w-0">
                  <dt className="flex items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                    <Wallet size={11} strokeWidth={1.7} aria-hidden="true" />
                    {copy.retainer}
                  </dt>
                  <dd className="mt-1 flex flex-wrap items-baseline gap-x-1 text-[13px] font-medium tabular-nums text-agentos-ink">
                    {number.format(project.retainerUsd)}
                    <span className="text-[10px] font-normal text-agentos-subtle">{copy.perMonth}</span>
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="flex items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                    <CalendarClock size={11} strokeWidth={1.7} aria-hidden="true" />
                    {copy.nextMilestone}
                  </dt>
                  <dd className="mt-1 text-[13px] font-medium text-agentos-ink">
                    {project.milestoneInDays > 0 ? copy.milestone(project.milestoneInDays) : copy.milestoneDone}
                  </dd>
                </div>
              </dl>
            </Card>
          );
        })}
      </div>

      <p className="text-[11px] leading-[1.6] text-agentos-subtle">{t.enterprise.mockNote}</p>
    </div>
  );
}
