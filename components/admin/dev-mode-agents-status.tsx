'use client';

import { useMemo } from 'react';

import type { DevStepSnapshot } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Статус работы агентов: точка состояния, число и до пяти мини-точек по шагам.
 *
 * Зачем отдельный компонент: капсула должна отвечать «работают ли агенты» одним
 * взглядом, но не раздуваться в список. Мини-точки — не декор: зелёная/пульс/
 * серая/красная совпадают с состояниями шагов в модалке, поэтому глаз переносит
 * смысл между капсулой и «Потоком». Для скринридера текст короче: `aria-label`
 * с числом в работе и числом ошибок.
 */

export interface DevModeAgentsStatusProps {
  steps: DevStepSnapshot[];
  agentsRunning: number;
  className?: string;
}

type GroupState = 'running' | 'waiting' | 'idle' | 'failed';

/** До пяти точек: остальные сворачиваются в «+», чтобы не растягивать HUD. */
const MINI_DOTS = 5;

export default function DevModeAgentsStatus({
  steps,
  agentsRunning,
  className,
}: DevModeAgentsStatusProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode;

  const { group, running, failed, label } = useMemo(() => {
    let runningCount = 0;
    let failedCount = 0;
    steps.forEach((step) => {
      if (step.state === 'running') runningCount += 1;
      if (step.state === 'failed') failedCount += 1;
    });

    const groupState: GroupState =
      failedCount > 0
        ? 'failed'
        : runningCount > 0
          ? 'running'
          : steps.length > 0
            ? 'waiting'
            : 'idle';

    const text =
      groupState === 'failed'
        ? copy.agentsStatus.failed(failedCount)
        : groupState === 'running'
          ? copy.agentsStatus.running(runningCount)
          : groupState === 'waiting'
            ? copy.agentsStatus.waiting
            : copy.agentsStatus.idle;

    return {
      group: groupState,
      running: runningCount,
      failed: failedCount,
      label: `${copy.header.agents(agentsRunning)}. ${text}`,
    };
  }, [agentsRunning, copy, steps]);

  const dot =
    group === 'running'
      ? 'bg-agentos-up'
      : group === 'failed'
        ? 'bg-agentos-down'
        : 'bg-agentos-islandMuted';

  return (
    <span className={cn('inline-flex items-center gap-1', className)} aria-label={label} role="img">
      <span className={cn('h-1.5 w-1.5 rounded-full', dot)} aria-hidden="true" />
      <span className="text-[11px] tabular-nums" aria-hidden="true">
        {running > 0 ? running : agentsRunning}
      </span>
      <span className="inline-flex items-center gap-[2px]" aria-hidden="true">
        {steps.slice(0, MINI_DOTS).map((step, index) => (
          <span key={`${index}-${step.agent}`} className="inline-flex">
            {step.state === 'running' && (
              <span className="h-1 w-1 rounded-full bg-agentos-up motion-safe:animate-pulse" />
            )}
            {step.state === 'done' && <span className="h-1 w-1 rounded-full bg-agentos-up/70" />}
            {step.state === 'failed' && <span className="h-1 w-1 rounded-full bg-agentos-down" />}
            {step.state === 'pending' && <span className="h-1 w-1 rounded-full bg-agentos-islandMuted/50" />}
          </span>
        ))}
      </span>
    </span>
  );
}
