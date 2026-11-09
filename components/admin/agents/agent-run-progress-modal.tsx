'use client';

import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CheckCircle2, Clock, X } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';

import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';
import { RUN_STAGE_COUNT, TICK_MS, progressAt } from './run-progress-timeline';

/**
 * Модалка прогресса запуска агента.
 *
 * Показывается сразу по клику «Запустить», пока `POST /api/admin/agents/run`
 * держит запрос: роут синхронный и отвечает одним JSON, поэтому без окна админ
 * видел бы только спиннер на карточке.
 *
 * Стадии двигает таймер (`run-progress-timeline.ts`), но «Done» и 100% ставит
 * только реальный ответ API — `phase === 'done'`. Это принципиально: фальшивое
 * «готово» запрещено, а ошибка закрывает окно и оставляет прежний баннер.
 *
 * Окно можно скрыть на любом шаге: запуск на сервере продолжается, а готовый
 * отчёт откроет `AgentResultModal`. Radix Dialog даёт фокус-трап и Escape;
 * классы печатной цепочки отчёта здесь намеренно не используются — PDF-модалка
 * не должна зависеть от этого окна.
 */

export type RunProgressPhase = 'running' | 'done';

/**
 * Часы стадий. `done` — ответ API уже пришёл: финал и 100%.
 *
 * Первое значение берётся из инициализатора, а не через setState в эффекте:
 * правило react-hooks/set-state-in-effect запрещает синхронный setState в
 * эффекте, и это же избавляет от мигания полосы на 0%.
 */
export function useRunProgress(phase: RunProgressPhase): { stage: number; percent: number } {
  const [timeline, setTimeline] = useState(() => progressAt(0));

  useEffect(() => {
    if (phase === 'done') return;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setTimeline(progressAt(Date.now() - startedAt));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [phase]);

  return phase === 'done' ? { stage: RUN_STAGE_COUNT - 1, percent: 100 } : timeline;
}

export default function AgentRunProgressModal({
  open,
  agentName,
  phase,
  onClose,
}: {
  open: boolean;
  agentName: string;
  phase: RunProgressPhase;
  /** Пользователь скрыл окно: запуск продолжается, отчёт откроется сам. */
  onClose: () => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.runProgress;
  const { stage, percent } = useRunProgress(phase);
  const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
  const currentStep = Math.min(stage + 1, RUN_STAGE_COUNT);
  const currentLabel = copy.stages[stage] ?? copy.stages[0];

  function stageStateOf(index: number): 'done' | 'current' | 'pending' {
    if (phase === 'done' || index < stage) return 'done';
    if (index === stage) return 'current';
    return 'pending';
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                {copy.title}
              </p>
              <Dialog.Title className="mt-1 truncate text-[16px] font-semibold tracking-[-0.3px] text-agentos-ink">
                {agentName}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={copy.hide}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Description className="mt-2 text-[12px] leading-[1.55] text-agentos-muted">
            {copy.subtitle}
          </Dialog.Description>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-agentos-subtle">
              <span className="tabular-nums">
                {copy.stepCounter(currentStep, RUN_STAGE_COUNT)}
              </span>
              <span className="tabular-nums">{safePercent}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={safePercent}
              aria-valuetext={copy.progressAria(currentLabel)}
              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-agentos-soft"
            >
              <div
                className="h-full rounded-full bg-agentos-ink transition-[width] duration-300"
                style={{ width: `${safePercent}%` }}
              />
            </div>
          </div>

          <ol className="mt-4 space-y-2">
            {copy.stages.map((label, index) => {
              const state = stageStateOf(index);
              return (
                <li key={`${index}-${label}`} className="flex items-center gap-2 text-[12px]">
                  <span
                    className={cn(
                      'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                      state === 'done'
                        ? 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                        : state === 'current'
                          ? 'border-agentos-ink/30 bg-agentos-soft text-agentos-ink'
                          : 'border-agentos-line bg-agentos-bg text-agentos-faint',
                    )}
                    aria-hidden="true"
                  >
                    {state === 'done' ? (
                      <CheckCircle2 size={12} strokeWidth={2.2} />
                    ) : state === 'current' ? (
                      <ThinkingOrb state="working" size={20} label="Загрузка" />
                    ) : (
                      <Clock size={12} strokeWidth={1.8} />
                    )}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 truncate',
                      state === 'done'
                        ? 'text-agentos-muted'
                        : state === 'current'
                          ? 'font-medium text-agentos-ink'
                          : 'text-agentos-subtle',
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          <p
            role="status"
            aria-live="polite"
            className="mt-4 text-[11.5px] leading-[1.5] text-agentos-muted"
          >
            {phase === 'done' ? copy.stages[RUN_STAGE_COUNT - 1] : copy.waiting}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
