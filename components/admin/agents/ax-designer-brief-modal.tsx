'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Braces, X } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';
import { useState, type FormEvent } from 'react';

import type { AgentSummary, AxDesignerBrief, AxDesignerMode } from '@/lib/agents/types';
import { useAdminI18n } from '../i18n';

/**
 * Бриф AX-дизайнера перед запуском.
 *
 * Роль отвечает на вопрос «сможет ли агент выполнить действие», поэтому вход —
 * адрес системы и режим, а не свободная идея:
 *   • `contract`/`acceptance` читают внешний сайт (`target` обязан быть http(s));
 *   • `orchestration` читает карту репозитория, и `target` — имя системы.
 *
 * Задача агента показывается только для приёмки: без критерия («записаться на
 * чистку и получить подтверждение») проверять нечего, и роль выдала бы зелёный
 * вердикт без сценария. Ограничения — необязательные рамки.
 *
 * Клиент валидирует те же пределы, что zod-схема на сервере
 * (`lib/agents/briefs.ts`): админ видит причину отказа до платного вызова, а
 * сервер остаётся единственным источником правды.
 */
const MODES: readonly AxDesignerMode[] = ['contract', 'acceptance', 'orchestration'];

export default function AxDesignerBriefModal({
  agent,
  runningId,
  onClose,
  onSubmit,
}: {
  agent: AgentSummary;
  /** id агента, который уже генерирует отчёт: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  onSubmit: (agent: AgentSummary, brief: AxDesignerBrief) => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.axDesigner;

  const [target, setTarget] = useState('');
  const [mode, setMode] = useState<AxDesignerMode>('contract');
  const [task, setTask] = useState('');
  const [constraints, setConstraints] = useState('');
  const [error, setError] = useState('');

  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBlocked) return;

    const trimmedTarget = target.trim();
    if (trimmedTarget.length < 5) {
      setError(copy.invalidTarget);
      return;
    }
    // Имя внутренней системы — свободный текст; всё остальное обязано быть
    // ссылкой, иначе сервер отклонит бриф, а запуск уже стоил бы токенов.
    if (mode !== 'orchestration' && !/^https?:\/\//i.test(trimmedTarget)) {
      setError(copy.invalidTarget);
      return;
    }

    const trimmedTask = task.trim();
    if (mode === 'acceptance' && trimmedTask.length < 10) {
      setError(copy.invalidTask);
      return;
    }

    setError('');
    onSubmit(agent, {
      target: trimmedTarget,
      mode,
      ...(mode === 'acceptance' ? { task: trimmedTask } : {}),
      ...(constraints.trim() ? { constraints: constraints.trim() } : {}),
    });
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                {agent.name}
              </p>
              <Dialog.Title className="mt-1 text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {copy.title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[420px] text-[12px] leading-[1.55] text-agentos-muted">
                {copy.subtitle}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.common.close}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Иконка вместо эмодзи: UI-правило запрещает эмодзи в интерфейсе. */}
              <p className="flex items-start gap-2 rounded-control border border-agentos-warn/40 bg-agentos-warn/5 px-3 py-2 text-[11.5px] leading-[1.55] text-agentos-warn">
                <AlertTriangle
                  size={14}
                  strokeWidth={1.8}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{copy.warning}</span>
              </p>

              <fieldset>
                <legend className="text-[11px] font-medium text-agentos-muted">
                  {copy.modeLabel}
                </legend>
                <div className="mt-1.5 grid gap-1.5">
                  {MODES.map((value) => {
                    const item = copy.modes[value];
                    const checked = mode === value;
                    return (
                      <label
                        key={value}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-control border px-3 py-2 transition-colors ${
                          checked
                            ? 'border-agentos-ink/40 bg-agentos-soft'
                            : 'border-agentos-line bg-agentos-bg hover:bg-agentos-soft'
                        }`}
                      >
                        <input
                          type="radio"
                          name="ax-designer-mode"
                          value={value}
                          checked={checked}
                          onChange={() => setMode(value)}
                          className="mt-0.5 h-3.5 w-3.5 accent-[var(--agentos-ink)]"
                        />
                        <span className="min-w-0">
                          <span className="block text-[12px] font-medium text-agentos-ink">
                            {item.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-[1.5] text-agentos-subtle">
                            {item.hint}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label
                  htmlFor="ax-designer-target"
                  className="text-[11px] font-medium text-agentos-muted"
                >
                  {copy.targetLabel}
                </label>
                <input
                  id="ax-designer-target"
                  type="text"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  placeholder={copy.targetPlaceholder}
                  maxLength={300}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-1.5 block w-full rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">{copy.targetHint}</p>
              </div>

              {mode === 'acceptance' ? (
                <div>
                  <label
                    htmlFor="ax-designer-task"
                    className="text-[11px] font-medium text-agentos-muted"
                  >
                    {copy.taskLabel}
                  </label>
                  <textarea
                    id="ax-designer-task"
                    value={task}
                    onChange={(event) => setTask(event.target.value)}
                    placeholder={copy.taskPlaceholder}
                    maxLength={300}
                    rows={3}
                    className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                  />
                  <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">{copy.taskHint}</p>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="ax-designer-constraints"
                  className="text-[11px] font-medium text-agentos-muted"
                >
                  {copy.constraintsLabel}
                </label>
                <textarea
                  id="ax-designer-constraints"
                  value={constraints}
                  onChange={(event) => setConstraints(event.target.value)}
                  placeholder={copy.constraintsPlaceholder}
                  maxLength={500}
                  rows={2}
                  className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
                  {copy.constraintsHint}
                </p>
              </div>

              {error ? (
                <p role="alert" className="text-[11.5px] text-agentos-down">
                  {error}
                </p>
              ) : null}
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line px-5 py-3">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  {copy.cancel}
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={isBlocked}
                aria-busy={isRunning}
                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isRunning ? (
                  <ThinkingOrb state="working" size={20} label="Загрузка" />
                ) : (
                  <Braces size={14} strokeWidth={1.8} aria-hidden="true" />
                )}
                {copy.submit}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
