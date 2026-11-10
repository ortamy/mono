'use client';

import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowRight, Check, Play, X } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import { GlassPanel } from '@/components/ui/glass';
import type { AgentRunResponse, EntitlementDto } from '@/lib/marketplace/api-types';
import { cn } from '@/lib/utils';

import { axCopy, type AxCopyLang } from './ax-copy';

/**
 * Модалка запуска купленного агента из кабинета.
 *
 * Почему модалка, а не кнопка «в один клик»: запуск тратит квоту тарифа и
 * требует режима (контракт или приёмка), а приёмка — ещё и задачи. Клиент должен
 * видеть, что именно сейчас произойдёт, до списания прогона.
 *
 * Прогресс честный в рамках синхронного роута: стадии двигает таймер, но «готово»
 * ставит только ответ сервера. Врать про завершение на таймере здесь дороже,
 * чем в админке: клиент уже заплатил за прогон.
 *
 * Стекло — на слое диалога (разрешено GLASS.md §6: «меню, диалог, поповер»).
 * Карточки списка остаются матовыми: три стеклянные карточки подряд нарушили бы
 * бюджет 90/9/1.
 */
const STAGE_MS = 8_000;

export default function AxRunDialog({
  agent,
  lang,
  open,
  onOpenChange,
  onCompleted,
  onOpenPackage,
}: {
  agent: EntitlementDto;
  lang: AxCopyLang;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Вызывается после успешного прогона: кабинет обновляет расход квоты. */
  onCompleted?: () => void;
  /** Переход к «Пакету» после успеха. */
  onOpenPackage: () => void;
}) {
  const copy = axCopy(lang);
  const acceptanceAllowed = agent.capabilities.includes('acceptance-mode');

  const [mode, setMode] = useState<'contract' | 'acceptance'>('contract');
  const [task, setTask] = useState('');
  const [phase, setPhase] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [stage, setStage] = useState(0);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [result, setResult] = useState<AgentRunResponse | null>(null);

  // Сброс состояния не нужен: кабинет монтирует диалог только когда он открыт,
  // поэтому каждый запуск начинается с чистых полей. Эффект с setState на
  // открытии был бы лишним каскадным рендером (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, copy.progressStages.length - 1));
    }, STAGE_MS);
    return () => window.clearInterval(timer);
  }, [phase, copy.progressStages.length]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === 'running') return;

    const trimmedTask = task.trim();
    if (mode === 'acceptance' && trimmedTask.length < 10) {
      setError(copy.taskHint);
      setErrorCode('invalid-task');
      setPhase('error');
      return;
    }

    setPhase('running');
    setStage(0);
    setError('');
    setErrorCode('');

    try {
      const response = await fetch('/api/dashboard/marketplace/agents/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          productSlug: agent.product.slug,
          mode,
          ...(mode === 'acceptance' ? { task: trimmedTask } : {}),
        }),
      });
      const payload = (await response.json()) as AgentRunResponse;

      if (!response.ok || !payload.ok) {
        setError(payload.error ?? copy.failed);
        setErrorCode(payload.code ?? '');
        setPhase('error');
        return;
      }

      setResult(payload);
      setPhase('done');
      onCompleted?.();
    } catch {
      setError(copy.failed);
      setErrorCode('network');
      setPhase('error');
    }
  }

  const gateError =
    errorCode === 'no-entitlement' ||
    errorCode === 'mode-not-allowed' ||
    errorCode === 'quota-exceeded';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 focus:outline-none">
          <GlassPanel className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-agentos bg-agentos-card">
            <header className="flex items-start justify-between gap-4 border-b border-agentos-line/60 px-5 py-4">
              <div className="min-w-0">
                <p className="text-eyebrow font-medium uppercase text-agentos-subtle">
                  {agent.product.copy[lang]?.name ?? agent.product.copy.ru.name}
                </p>
                <Dialog.Title className="mt-1 text-h3 text-agentos-ink">{copy.runTitle}</Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[420px] text-small text-agentos-muted">
                  {copy.runLead}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={copy.close}
                  className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <X size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </header>

            {phase === 'done' && result ? (
              <div className="px-5 py-5" aria-live="polite">
                <p className="flex items-center gap-2 text-ui font-medium text-agentos-ink">
                  <Check size={16} strokeWidth={2} className="text-agentos-up" aria-hidden="true" />
                  {copy.success}
                </p>
                <ul className="mt-3 space-y-1.5 text-small text-agentos-muted">
                  <li>{copy.artifactsReady(result.artifacts?.length ?? 0)}</li>
                  {(result.artifactsDropped?.length ?? 0) > 0 ? (
                    <li>{copy.artifactsDropped(result.artifactsDropped?.length ?? 0)}</li>
                  ) : null}
                  {(result.artifacts?.length ?? 0) === 0 ? <li>{copy.artifactsNone}</li> : null}
                  {result.usage ? (
                    <li className="tabular-nums">
                      {result.usage.usedRuns}
                      {result.usage.limitRuns !== null ? ` / ${result.usage.limitRuns}` : ''}
                    </li>
                  ) : null}
                </ul>

                {/*
                 * Главный результат прогона — текст отчёта. До этого он жил
                 * только в ответе API и в `agent_runs`, поэтому клиент платил
                 * за прогон и не видел ничего. Показываем как есть: Markdown
                 * читается и в <pre>, а отдельный рендерер — следующий шаг.
                 */}
                {result.run?.outputText?.trim() ? (
                  <div className="mt-4">
                    <p className="text-meta font-medium text-agentos-muted">{copy.reportLabel}</p>
                    <pre className="mt-1.5 max-h-[40vh] overflow-auto whitespace-pre-wrap rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 font-agentos text-small leading-[1.6] text-agentos-graphite">
                      {result.run.outputText}
                    </pre>
                  </div>
                ) : null}

                <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onOpenPackage}
                    className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-3 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {copy.openPackage}
                    <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      {copy.close}
                    </button>
                  </Dialog.Close>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col">
                <div className="space-y-4 px-5 py-4">
                  <fieldset disabled={phase === 'running'}>
                    <legend className="text-meta font-medium text-agentos-muted">
                      {copy.modeLabel}
                    </legend>
                    <div className="mt-1.5 grid gap-1.5">
                      {(['contract', 'acceptance'] as const).map((value) => {
                        const item = copy.modes[value];
                        const locked = value === 'acceptance' && !acceptanceAllowed;
                        const checked = mode === value;
                        return (
                          <label
                            key={value}
                            className={cn(
                              'flex items-start gap-2.5 rounded-control border px-3 py-2 transition-colors',
                              locked
                                ? 'cursor-not-allowed border-agentos-line/60 bg-agentos-bg opacity-70'
                                : 'cursor-pointer',
                              !locked && checked
                                ? 'border-agentos-ink/40 bg-agentos-soft'
                                : !locked
                                  ? 'border-agentos-line bg-agentos-bg hover:bg-agentos-soft'
                                  : '',
                            )}
                          >
                            <input
                              type="radio"
                              name="ax-run-mode"
                              value={value}
                              checked={checked}
                              disabled={locked || phase === 'running'}
                              onChange={() => setMode(value)}
                              className="mt-0.5 h-3.5 w-3.5 accent-[var(--agentos-ink)]"
                            />
                            <span className="min-w-0">
                              <span className="block text-caption font-medium text-agentos-ink">
                                {item.label}
                              </span>
                              <span className="mt-0.5 block text-meta text-agentos-subtle">
                                {locked ? copy.modeLocked : item.hint}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {mode === 'acceptance' ? (
                    <div>
                      <label htmlFor="ax-run-task" className="text-meta font-medium text-agentos-muted">
                        {copy.taskLabel}
                      </label>
                      <textarea
                        id="ax-run-task"
                        value={task}
                        onChange={(event) => setTask(event.target.value)}
                        placeholder={copy.taskPlaceholder}
                        maxLength={300}
                        rows={3}
                        disabled={phase === 'running'}
                        className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                      />
                      <p className="mt-1 text-meta text-agentos-subtle">{copy.taskHint}</p>
                    </div>
                  ) : null}

                  {phase === 'running' ? (
                    <div
                      aria-live="polite"
                      className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-3"
                    >
                      <p className="flex items-center gap-2 text-ui font-medium text-agentos-ink">
                        <ThinkingOrb state="working" size={20} label="Загрузка" />
                        {copy.progressTitle}
                      </p>
                      <ol className="mt-2 space-y-1 text-meta text-agentos-muted">
                        {copy.progressStages.map((label, index) => (
                          <li key={label} className="flex items-center gap-2">
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                index < stage
                                  ? 'bg-agentos-up'
                                  : index === stage
                                    ? 'bg-agentos-ink'
                                    : 'bg-agentos-faint',
                              )}
                              aria-hidden="true"
                            />
                            {label}
                          </li>
                        ))}
                      </ol>
                      <p className="mt-2 text-meta text-agentos-subtle">{copy.progressHint}</p>
                    </div>
                  ) : null}

                  {phase === 'error' && error ? (
                    <div
                      role="alert"
                      className="rounded-control border border-agentos-down/40 bg-agentos-down/5 px-3 py-2.5"
                    >
                      <p className="flex items-start gap-2 text-meta text-agentos-down">
                        <AlertTriangle
                          size={14}
                          strokeWidth={1.8}
                          className="mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        {error}
                      </p>
                      {gateError ? (
                        <Link
                          href={lang === 'en' ? '/en/marketplace' : '/marketplace'}
                          className="mt-2 inline-flex items-center gap-1 text-meta font-medium text-agentos-ink underline decoration-agentos-line underline-offset-4"
                        >
                          {copy.gateUpgrade}
                          <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line/60 px-5 py-3">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      disabled={phase === 'running'}
                      className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-3 text-ui font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                    >
                      {copy.cancel}
                    </button>
                  </Dialog.Close>
                  <button
                    type="submit"
                    disabled={phase === 'running' || !agent.usable}
                    aria-busy={phase === 'running'}
                    className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {phase === 'running' ? (
                      <ThinkingOrb state="working" size={20} label="Загрузка" />
                    ) : (
                      <Play size={14} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {copy.submit}
                  </button>
                </footer>
              </form>
            )}
          </GlassPanel>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
