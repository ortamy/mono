'use client';

import { cn } from '@/lib/utils';

import { isStubAgent, type AgentSummary } from '@/lib/agents/types';
import { useAdminI18n } from '../../i18n';
import { PRIORITY_DOT } from '../priority-dot';
import { formatMoment } from './format';

/**
 * Вкладка «Обзор»: три числа, полная роль и регламент запуска.
 *
 * Зачем KPI-полоса, а не ещё один абзац. Карточка в сетке показывает только
 * счётчик ценности; админ, открывший паспорт, обычно решает «запускать или
 * нет» и хочет видеть, когда агент работал последний раз и не сыпется ли он.
 * Три числа отвечают на это до чтения описания.
 *
 * Все значения уже пришли в `AgentSummary` из `GET /api/admin/agents`, поэтому
 * вкладка не делает запросов и открывается мгновенно.
 *
 * «Успех» считается по прогонам задач (`runsCount` / `successCount`), а не по
 * отчётам модели: у отчётов нет статуса задачи, и подменять одно другим значило
 * бы показывать красивую цифру из разных источников. Ноль запусков — прочерк,
 * а не «0%»: процент без знаменателя врёт.
 */
export default function OverviewTab({ agent }: { agent: AgentSummary }) {
  const { lang, t } = useAdminI18n();
  const copy = t.agents.passport.overview;
  const isStub = isStubAgent(agent.slug);

  const successRate =
    agent.runsCount > 0 ? `${Math.round((agent.successCount / agent.runsCount) * 100)}%` : '—';

  const metrics = [
    {
      id: 'reports',
      label: copy.reports,
      value: String(agent.valueCount),
      hint: copy.reportsHint,
    },
    {
      id: 'last-run',
      label: copy.lastRun,
      value: agent.lastRunAt ? formatMoment(agent.lastRunAt, lang) : '—',
      // Подсказку здесь не печатаем: прочерк сам читается как «не запускался»,
      // а текст «ещё не запускался» в трети ширины обрезался бы многоточием.
      hint: undefined,
    },
    {
      id: 'success',
      label: copy.success,
      value: successRate,
      hint: agent.runsCount > 0 ? copy.successHint(agent.successCount, agent.runsCount) : undefined,
    },
  ];

  const schedule = [
    {
      id: 'frequency',
      label: t.agents.passport.frequencyLabel,
      value: agent.frequency,
    },
    {
      id: 'role',
      label: t.agents.passport.roleLabel,
      value: t.agents.passport.roleNames[agent.agentType],
    },
    {
      id: 'tasks',
      label: copy.tasks,
      value: String(agent.tasksCount),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Полоса показателей: одна рамка и волосяные разделители вместо трёх
          карточек в карточке. */}
      <dl className="grid grid-cols-3 divide-x divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
        {metrics.map((metric) => (
          <div key={metric.id} className="min-w-0 px-2.5 py-2.5 sm:px-3">
            <dt className="text-[9.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
              {metric.label}
            </dt>
            <dd className="mt-1 truncate text-[14px] font-medium tabular-nums tracking-[-0.2px] text-agentos-ink sm:text-[17px]">
              {metric.value}
            </dd>
            {metric.hint ? (
              <p className="mt-0.5 truncate text-[10px] text-agentos-subtle">{metric.hint}</p>
            ) : null}
          </div>
        ))}
      </dl>

      <section aria-labelledby="admin-passport-purpose">
        <h3
          id="admin-passport-purpose"
          className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle"
        >
          {t.agents.passport.whatItDoes}
        </h3>
        <p className="mt-1.5 max-w-[62ch] text-[13px] leading-[1.65] text-agentos-ink">
          {agent.description}
        </p>
      </section>

      <section aria-labelledby="admin-passport-schedule">
        <h3
          id="admin-passport-schedule"
          className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle"
        >
          {copy.schedule}
        </h3>
        <dl className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {schedule.map((item) => (
            <div key={item.id} className="flex items-baseline justify-between gap-3">
              <dt className="text-[11.5px] text-agentos-muted">{item.label}</dt>
              <dd className="truncate text-right text-[12.5px] font-medium text-agentos-ink">
                {item.value}
              </dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[11.5px] text-agentos-muted">{t.agents.passport.priorityLabel}</dt>
            <dd className="inline-flex items-center gap-1.5 text-right text-[12.5px] font-medium text-agentos-ink">
              <span
                className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PRIORITY_DOT[agent.priority])}
                aria-hidden="true"
              />
              {t.agents.priorityNames[agent.priority]}
            </dd>
          </div>
        </dl>
      </section>

      {isStub ? (
        <p className="rounded-control border border-agentos-line bg-agentos-soft px-3 py-2 text-[11.5px] leading-[1.55] text-agentos-muted">
          {t.agents.stubRunHint}
        </p>
      ) : (
        <p className="text-[11.5px] leading-[1.55] text-agentos-subtle">{copy.runHint}</p>
      )}
    </div>
  );
}
