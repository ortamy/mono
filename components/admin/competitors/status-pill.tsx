'use client';

/**
 * Пилюля статуса конкурента: жизненный цикл досье важнее статуса прогона.
 *
 * Архив/пауза показываются даже при старом завершённом отчёте: иначе карточка
 * «Готово» у конкурента, которого мы сняли с наблюдения, вводит в заблуждение.
 */

import type { CompetitorLifecycleStatus, CompetitorRunSummary } from '@/lib/competitors/types';
import { cn } from '@/lib/utils';

import { ThinkingOrb } from '../ThinkingOrb';
import { useAdminI18n } from '../i18n';

export type CompetitorVisualStatus =
  | 'idle'
  | 'running'
  | 'done'
  | 'failed'
  | 'paused'
  | 'archived';

export function competitorStatusOf(
  lifecycle: CompetitorLifecycleStatus,
  latest: CompetitorRunSummary | null,
): CompetitorVisualStatus {
  if (lifecycle === 'archived') return 'archived';
  if (lifecycle === 'paused') return 'paused';
  if (!latest) return 'idle';
  if (latest.status === 'completed') return 'done';
  if (latest.status === 'failed') return 'failed';
  return 'running';
}

export function CompetitorStatusPill({
  lifecycle,
  latest,
  className,
}: {
  lifecycle: CompetitorLifecycleStatus;
  latest: CompetitorRunSummary | null;
  className?: string;
}) {
  const { t } = useAdminI18n();
  const copy = t.competitors;
  const status = competitorStatusOf(lifecycle, latest);
  const busy = status === 'running';

  const phase = latest ? copy.progress.phases[latest.progress.phase] ?? '' : '';
  const label = busy && latest
    ? copy.progress.label(
        phase,
        Math.min(latest.progress.done, latest.progress.total),
        latest.progress.total,
      )
    : copy.statuses[status];

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-meta',
        status === 'running' && 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink',
        status === 'done' && 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
        status === 'failed' && 'border-agentos-downLine bg-agentos-downSoft text-agentos-downText',
        (status === 'idle' || status === 'paused' || status === 'archived') &&
          'border-agentos-line bg-agentos-bg text-agentos-muted',
        className,
      )}
    >
      {busy ? (
        <ThinkingOrb state="searching" size={20} label={label} decorative />
      ) : null}
      <span className="truncate">{label}</span>
    </span>
  );
}
