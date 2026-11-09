'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Wand2, X } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';
import { useState, type FormEvent } from 'react';

import type { AgentSummary, PromptArchitectBrief } from '@/lib/agents/types';
import { useAdminI18n } from '../i18n';

/**
 * Бриф «Prompt Architect» перед запуском.
 *
 * Роль превращает сырую идею владельца в двухфазный промпт для DSH: Phase 1 —
 * разведка по канону репозитория, Phase 2 — исполнение с проверками и финальной
 * строкой `git push origin main`. Без входа она написала бы промпт «вообще»,
 * поэтому админ вводит идею здесь, а не в чате с моделью.
 *
 * Своя модалка, а не общая с «Ведущим разработчиком»: у того вход —
 * структурированный запрос на фичу, у этого — идея в свободной форме. Формы
 * несовместимы, и общий компонент пришлось бы ветвить по слагу внутри — ровно та
 * же связность, но с двумя наборами полей.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape и возврат фокуса на кнопку
 * запуска. Родитель рендерит компонент только для выбранного агента, поэтому
 * поля не переживают закрытие и не подставляют прошлую идею в следующий запуск.
 *
 * `idea` — единственное обязательное поле: сервер валидирует его
 * `min(10).max(2000)` (`lib/agents/briefs.ts`), и модалка держит тот же предел,
 * чтобы админ видел причину отказа до платного вызова.
 *
 * В клиент импортируются только слаг и тип брифа из `lib/agents/types`:
 * серверный модуль роли притащил бы в бандл системный промпт и `node:fs`.
 */

/**
 * Ключи подсказок. Порядок — от простого к сложному: витрина агентов, деньги и
 * онбординг покрывают три разных типа идеи.
 */
const PRESET_KEYS = ['marketplace', 'billing', 'onboarding'] as const;

export default function PromptArchitectBriefModal({
  agent,
  runningId,
  onClose,
  onSubmit,
}: {
  agent: AgentSummary;
  /** id агента, который уже генерирует отчёт: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  onSubmit: (agent: AgentSummary, brief: PromptArchitectBrief) => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.promptArchitect;

  const [idea, setIdea] = useState('');
  const [constraints, setConstraints] = useState('');
  /**
   * Подсказка, которую модалка подставила последней.
   *
   * Нужна, чтобы клик по чипу не стирал текст, который админ уже написал: поле
   * заменяется, только если оно пустое или всё ещё содержит предыдущую подсказку.
   */
  const [appliedPreset, setAppliedPreset] = useState<string | null>(null);
  const [error, setError] = useState('');

  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;

  function applyPreset(label: string) {
    const trimmed = idea.trim();
    if (trimmed !== '' && trimmed !== appliedPreset) return;
    setIdea(label);
    setAppliedPreset(label);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBlocked) return;

    const trimmedIdea = idea.trim();
    if (trimmedIdea.length < 10) {
      setError(copy.invalid);
      return;
    }

    setError('');
    onSubmit(agent, {
      idea: trimmedIdea,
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

              <p className="text-[11.5px] leading-[1.55] text-agentos-subtle">{copy.contextHint}</p>

              <div>
                <label
                  htmlFor="prompt-architect-idea"
                  className="text-[11px] font-medium text-agentos-muted"
                >
                  {copy.ideaLabel}
                </label>
                <textarea
                  id="prompt-architect-idea"
                  value={idea}
                  onChange={(event) => setIdea(event.target.value)}
                  placeholder={copy.ideaPlaceholder}
                  maxLength={2000}
                  rows={6}
                  autoFocus
                  className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {PRESET_KEYS.map((key) => {
                    const label = copy.presets[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyPreset(label)}
                        aria-label={copy.presetAria(label)}
                        className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">{copy.ideaHint}</p>
              </div>

              <div>
                <label
                  htmlFor="prompt-architect-constraints"
                  className="text-[11px] font-medium text-agentos-muted"
                >
                  {copy.constraintsLabel}
                </label>
                <textarea
                  id="prompt-architect-constraints"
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
                  <Wand2 size={14} strokeWidth={1.8} aria-hidden="true" />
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
