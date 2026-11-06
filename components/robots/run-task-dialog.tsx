'use client';

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Play, X } from 'lucide-react';

import type { RobotAgent } from '@/lib/robots-log';

/**
 * Модалка «Запустить агента».
 *
 * Пока это заглушка: задача никуда не уходит, а после отправки превращается в
 * запись ленты (см. RobotsDashboard). Поэтому здесь нет ни запроса, ни
 * состояния загрузки — только ввод и две кнопки.
 *
 * Доступность даёт Radix Dialog: фокус-трап, закрытие по Escape и клику по
 * оверлею, возврат фокуса на кнопку-триггер, `role="dialog"` и `aria-modal`.
 * Пустую задачу не отправляем — кнопка «Запустить» выключена, а поле связано с
 * подсказкой через aria-describedby.
 *
 * Текст задачи живёт в RunTaskForm, а не здесь: форму монтируют с key по id
 * агента, поэтому смена агента пересоздаёт поле вместе с состоянием. Это
 * заменяет useEffect-сброс — эффект со setState давал каскадный рендер и лишний
 * кадр со старым текстом в новом окне.
 */

interface RunTaskDialogProps {
  /** Агент, для которого открыта модалка; null — модалка закрыта. */
  agent: RobotAgent | null;
  onOpenChange: (open: boolean) => void;
  onLaunch: (agent: RobotAgent, task: string) => void;
}

export default function RunTaskDialog({ agent, onOpenChange, onLaunch }: RunTaskDialogProps) {
  return (
    <Dialog.Root open={Boolean(agent)} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-6">
          {agent && <RunTaskForm key={agent.id} agent={agent} onLaunch={onLaunch} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Тело окна для конкретного агента.
 *
 * Отдельный компонент нужен ради key у вызывающей стороны: другой агент —
 * другой экземпляр, поэтому поле всегда открывается пустым и задача от Coder
 * не уйдёт Reviewer одним нажатием.
 */
function RunTaskForm({ agent, onLaunch }: { agent: RobotAgent; onLaunch: (agent: RobotAgent, task: string) => void }) {
  const [task, setTask] = useState('');
  const trimmed = task.trim();
  const canSubmit = trimmed.length > 0;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    onLaunch(agent, trimmed);
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Запустить {agent.name}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
            Опишите задачу — агент возьмёт её в работу. В демо-режиме запись появится только в ленте этой
            страницы.
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            aria-label="Закрыть окно запуска"
            className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </Dialog.Close>
      </div>

      <form onSubmit={handleSubmit} className="mt-5">
        <label
          htmlFor="run-task"
          className="block text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-faint"
        >
          Задача
        </label>
        <textarea
          id="run-task"
          value={task}
          onChange={(event) => setTask(event.target.value)}
          rows={3}
          autoFocus
          maxLength={280}
          placeholder="Например: собрать отчёт по сбоям за сегодня"
          aria-describedby="run-task-hint"
          className="mt-2 w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] leading-[1.5] text-agentos-ink placeholder:text-agentos-subtle focus-visible:border-agentos-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/20"
        />
        <p id="run-task-hint" className="mt-1.5 text-[11px] text-agentos-faint">
          {trimmed.length > 0 ? `${trimmed.length} / 280` : 'Короткое описание, что нужно сделать'}
        </p>

        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Dialog.Close asChild>
            <button
              type="button"
              className="inline-flex h-9 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              Отмена
            </button>
          </Dialog.Close>
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:pointer-events-none disabled:opacity-50"
          >
            <Play size={11} strokeWidth={2.2} aria-hidden="true" />
            Запустить
          </button>
        </div>
      </form>
    </>
  );
}
