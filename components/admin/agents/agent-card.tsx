'use client';

/**
 * Карточка агента: единственный каркас для всей сетки `/admin/agents`.
 *
 * Зачем отдельный компонент. Раньше стандартная разметка жила инлайном в
 * `agents-panel.tsx`, а AEO-Агент рисовал свою копию — с другими метриками,
 * двумя кнопками и своим статусом. Любая правка внешнего вида требовала двух
 * дизайнов и разъезжалась на первой же. Теперь у всех ролей один каркас, а
 * различаются они только слотами:
 *
 *   • `metrics` — стандартный блок «Ценность / Последний запуск»;
 *   • `recentRuns` — история запусков (у AEO вместо неё `aside`);
 *   • `run` — одна залитая кнопка «Запустить» в футере;
 *   • `actions` — вторичные действия: follow-up Hunter и паспорт (ⓘ).
 *
 * Статус — общий словарь `agents.running` / `agents.idle`. Источник `busy`
 * родитель выбирает сам: обычные роли — `runningId`/`agent.status`, AEO —
 * статус последнего прогона. Словарь и бейдж при этом одни.
 *
 * Классы CTA экспортируются, чтобы вторичные кнопки в панели (`follow-up`,
 * паспорт) не заводили четвёртую копию одной и той же строки.
 */

import { CheckCircle2, Clock, Play, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';

import { agentIntelligenceLevel } from '@/lib/agents/intelligence';
import { isStubAgent, type AgentSummary, type TaskRun } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';

import { ThinkingOrb } from '../ThinkingOrb';
import { useAdminI18n } from '../i18n';
import { AgentGlyph } from './agent-icon';
import { PRIORITY_DOT } from './priority-dot';

/** Карточка: один класс на все роли, включая AEO. */
export const AGENT_CARD =
  'flex flex-col rounded-[8px] border border-agentos-line bg-agentos-card p-4';

/** Главная CTA карточки: ровно одна на роль, всегда «Запустить». */
export const AGENT_CARD_PRIMARY_ACTION =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

/** Вторичное текстовое действие в футере: follow-up Hunter. */
export const AGENT_CARD_SECONDARY_ACTION =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

/** Иконочное действие в футере: паспорт агента. */
export const AGENT_CARD_ICON_ACTION =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

/** Ячейка метрики: ровно две, как в стандартном блоке карточки. */
export interface AgentCardMetric {
  label: string;
  value: ReactNode;
}

/** Запуск роли из футера. */
export interface AgentCardRun {
  label: string;
  onRun: () => void;
  disabled?: boolean;
  /** Идёт прогон: в кнопке появляется орб, `aria-busy` включается. */
  busy?: boolean;
  /** Причина блокировки (роль-заглушка) — уходит в нативный тултип. */
  title?: string;
}

export interface AgentCardProps {
  agent: AgentSummary;
  /** Моно-строка под именем: слаг роли или сайт клиента (AEO). */
  subtitle?: string;
  /** Стандартные метрики: «Ценность» и «Последний запуск». */
  metrics: readonly [AgentCardMetric, AgentCardMetric];
  /** История запусков; пустой массив — честное «запусков ещё не было». */
  recentRuns?: TaskRun[];
  /** Роль-специфичная строка вместо истории запусков (AEO — последний аудит). */
  aside?: ReactNode;
  run: AgentCardRun;
  /** Вторичные действия футера: follow-up, паспорт. */
  actions?: ReactNode;
  /** Бейдж «работает/свободен»; источник выбирает родитель. */
  busy: boolean;
  className?: string;
}

function runIcon(status: TaskRun['status']) {
  if (status === 'success') {
    return <CheckCircle2 size={13} className="text-agentos-upText" aria-hidden="true" />;
  }
  if (status === 'failed' || status === 'timeout') {
    return <XCircle size={13} className="text-agentos-down" aria-hidden="true" />;
  }
  return <Clock size={13} className="text-agentos-muted" aria-hidden="true" />;
}

export default function AgentCard({
  agent,
  subtitle,
  metrics,
  recentRuns,
  aside,
  run,
  actions,
  busy,
  className,
}: AgentCardProps) {
  const { t } = useAdminI18n();
  const isStub = isStubAgent(agent.slug);

  return (
    <article className={cn(AGENT_CARD, className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              role="img"
              aria-label={t.agents.priorityNames[agent.priority]}
              title={t.agents.priorityNames[agent.priority]}
              className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PRIORITY_DOT[agent.priority])}
            />
            <AgentGlyph slug={agent.slug} size={16} className="shrink-0 text-agentos-muted" />
            <h3 className="min-w-0 truncate text-[14px] font-semibold text-agentos-ink">
              {agent.name}
            </h3>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-agentos-subtle">
            {subtitle ?? agent.slug}
            <span className="rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 font-sans text-[10px] uppercase tracking-[0.06em]">
              {t.agents.categoryNames[agent.category]}
            </span>
            {/* Потолок роли, а не уровень аккаунта: карточка глобальная, поэтому
                честно показывает, что эта роль умеет максимум. */}
            <IntelligenceBadge level={agentIntelligenceLevel(agent.slug)} size="xs" />
            {/* Заглушка: запуска ещё нет, поэтому чип честно говорит об этом
                рядом со слагом. */}
            {isStub ? (
              <span className="rounded-full border border-agentos-warn/40 bg-agentos-warn/5 px-1.5 py-0.5 font-sans text-[10px] uppercase tracking-[0.06em] text-agentos-warn">
                {t.agents.stubBadge}
              </span>
            ) : null}
          </p>
        </div>
        <span
          role="status"
          aria-live="polite"
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]',
            busy
              ? 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink'
              : 'border-agentos-line bg-agentos-bg text-agentos-muted',
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              busy ? 'bg-agentos-up animate-pulse' : 'bg-agentos-faint',
            )}
            aria-hidden="true"
          />
          {busy ? t.agents.running : t.agents.idle}
        </span>
      </div>

      <p className="mt-2 line-clamp-2 text-[12px] leading-[1.55] text-agentos-muted">
        {agent.description}
      </p>
      <p className="mt-1 flex items-center gap-1 text-[11px] text-agentos-subtle">
        <Clock size={11} className="shrink-0 text-agentos-faint" aria-hidden="true" />
        <span className="sr-only">{t.agents.frequencyLabel} </span>
        {agent.frequency}
      </p>

      <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-agentos-line py-2.5">
        {metrics.map((metric) => (
          <div key={metric.label} className="min-w-0">
            <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
              {metric.label}
            </dt>
            <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">
              {metric.value}
            </dd>
          </div>
        ))}
      </dl>

      {aside ??
        (recentRuns ? (
          recentRuns.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {recentRuns.map((run) => (
                <li
                  key={run.id}
                  className="flex items-start gap-1.5 text-[11.5px] text-agentos-muted"
                >
                  <span className="mt-0.5 shrink-0">{runIcon(run.status)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-agentos-ink">
                      {run.taskName || t.agents.taskFallback}
                    </span>
                    <span className="block truncate">
                      {run.summary || t.tasks.runStatuses[run.status]}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[11.5px] text-agentos-muted">{t.agents.noRuns}</p>
          )
        ) : null)}

      <div className="mt-auto flex items-center gap-2 pt-3">
        <button
          type="button"
          onClick={run.onRun}
          disabled={run.disabled}
          aria-busy={run.busy}
          title={run.title}
          className={AGENT_CARD_PRIMARY_ACTION}
        >
          {run.busy ? (
            <ThinkingOrb state="working" size={20} label={run.label} decorative />
          ) : (
            <Play size={13} strokeWidth={2.2} aria-hidden="true" />
          )}
          {run.label}
        </button>
        {actions}
      </div>
    </article>
  );
}
