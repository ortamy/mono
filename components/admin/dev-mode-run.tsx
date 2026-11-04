'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';

import type { DevRunPlan } from '@/lib/admin/dev-mode';
import { useAdminI18n } from './i18n';

/**
 * Пакет M: запуск мета-оркестратора прямо из шторки.
 *
 * Почему здесь, а не в капсуле: свободный ввод требует клавиатуры и места, а
 * капсула высотой 36 px — не то место. В свёрнутом виде осталась одна кнопка
 * «Промпт», которая раскрывает лист и ставит курсор в поле (`composerToken`).
 *
 * Что важно по инвариантам:
 *   • запуск идёт через существующий `POST /api/admin/agents/orchestrate` —
 *     новый роут не нужен, ключи модели остаются на сервере;
 *   • до запуска честно написано «≈2 вызова модели» — это платный вызов, и
 *     капсула не должна превращаться в кнопку «сжечь бюджет»;
 *   • план приходит уже в `awaiting_approval`; `Approve`/`Reject` — тот же
 *     серверный гейт, что и в модалке агентов, просто кнопки ближе.
 */

export interface DevModeRunProps {
  planning: boolean;
  plan: DevRunPlan | null;
  deciding: boolean;
  error: string;
  /** Счётчик из провайдера: каждое новое значение фокусирует поле ввода. */
  focusToken: number;
  onRun: (goal: string) => void;
  onDecide: (decision: 'approve' | 'reject') => void;
}

export default function DevModeRun({
  planning,
  plan,
  deciding,
  error,
  focusToken,
  onRun,
  onDecide,
}: DevModeRunProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode.run;
  const approveCopy = t.devMode.hitl;

  const [goal, setGoal] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusToken > 0) inputRef.current?.focus();
  }, [focusToken]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (planning) return;
    onRun(goal);
  }

  return (
    <section className="shrink-0 rounded-agentos border border-agentos-line bg-agentos-bg">
      <header className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-1.5">
        <div className="min-w-0">
          <h3 className="text-[12px] font-semibold tracking-[-0.2px] text-agentos-ink">{copy.heading}</h3>
          <p className="text-[10.5px] leading-[1.4] text-agentos-subtle">
            {copy.subtitle} · {copy.cost}
          </p>
        </div>
        {planning && (
          <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-agentos-muted" role="status">
            <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
            {copy.planning}
          </span>
        )}
      </header>

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5 px-3 py-2">
        <label className="sr-only" htmlFor="dev-mode-goal">
          {copy.placeholder}
        </label>
        <input
          id="dev-mode-goal"
          ref={inputRef}
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          placeholder={copy.placeholder}
          disabled={planning}
          maxLength={1000}
          className="h-7 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-2 text-[16px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink disabled:opacity-60 sm:text-[12px]"
        />
        <button
          type="submit"
          disabled={planning}
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-control bg-agentos-ink px-2.5 text-[11px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <Play size={11} strokeWidth={2} aria-hidden="true" />
          {copy.send}
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5 px-3 pb-2">
        {copy.presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => onRun(preset.goal)}
            disabled={planning}
            className="inline-flex h-6 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-1.5 text-[10.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="px-3 pb-2 text-[11px] leading-[1.45] text-agentos-down">
          {error}
        </p>
      )}

      {plan && (
        <div className="mx-3 mb-2 rounded-control border border-agentos-line bg-agentos-card p-2">
          <p className="text-[11.5px] leading-[1.5] text-agentos-ink">{plan.goal}</p>
          <p className="mt-0.5 font-mono text-[10.5px] tabular-nums text-agentos-subtle">
            {copy.planReady(plan.steps)} · {plan.impact}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onDecide('approve')}
              disabled={deciding}
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control bg-agentos-ink px-2.5 text-[11px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {deciding ? (
                <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
              ) : null}
              {approveCopy.approve}
            </button>
            <button
              type="button"
              onClick={() => onDecide('reject')}
              disabled={deciding}
              className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {approveCopy.reject}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
