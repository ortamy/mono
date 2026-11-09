'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Play, X } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';
import { useState, type FormEvent } from 'react';

import type { AgentSummary, RevenueScoutBrief } from '@/lib/agents/types';
import { useAdminI18n } from '../i18n';

/**
 * Бриф «Разведчика выручки» перед запуском.
 *
 * Карточка агента запускает остальные роли одним кликом, но этой нужен вход:
 * отрасль и город. Без них отчёт был бы либо пустым, либо про «рынок вообще».
 *
 * Модалка — единственное место, где админ вводит числа. Проверенный ICP
 * (`icpCount`) уходит в промпт как `[ВВОД]` и не «уточняется» моделью; пустое
 * поле означает «оцени диапазоном», а не ноль.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape и возврат фокуса на кнопку
 * запуска. `agent` всегда не-null: родитель рендерит компонент только для
 * выбранного агента, поэтому состояние полей не переживает закрытие и не
 * подставляет прошлый город в следующий запуск.
 */
export default function RevenueScoutBriefModal({
  agent,
  runningId,
  onClose,
  onSubmit,
}: {
  agent: AgentSummary;
  /** id агента, который уже генерирует отчёт: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  onSubmit: (agent: AgentSummary, brief: RevenueScoutBrief) => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.revenueScout;

  const [industry, setIndustry] = useState(copy.defaultIndustry);
  const [city, setCity] = useState(copy.defaultCity);
  const [icpCount, setIcpCount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBlocked) return;

    const trimmedIndustry = industry.trim();
    const trimmedCity = city.trim();
    if (trimmedIndustry.length < 2 || trimmedCity.length < 2) {
      setError(copy.invalid);
      return;
    }

    let parsedIcp: number | undefined;
    if (icpCount.trim()) {
      const value = Number(icpCount);
      if (!Number.isInteger(value) || value < 0 || value > 1_000_000) {
        setError(copy.icpInvalid);
        return;
      }
      parsedIcp = value;
    }

    setError('');
    onSubmit(agent, {
      industry: trimmedIndustry,
      city: trimmedCity,
      ...(parsedIcp !== undefined ? { icpCount: parsedIcp } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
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
              <p className="rounded-control border border-agentos-warn/40 bg-agentos-warn/5 px-3 py-2 text-[11.5px] leading-[1.55] text-agentos-warn">
                ⚠️ {copy.warning}
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="revenue-scout-industry"
                    className="text-[11px] font-medium text-agentos-muted"
                  >
                    {copy.industryLabel}
                  </label>
                  <input
                    id="revenue-scout-industry"
                    value={industry}
                    onChange={(event) => setIndustry(event.target.value)}
                    placeholder={copy.industryPlaceholder}
                    maxLength={80}
                    autoFocus
                    className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="revenue-scout-city"
                    className="text-[11px] font-medium text-agentos-muted"
                  >
                    {copy.cityLabel}
                  </label>
                  <input
                    id="revenue-scout-city"
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder={copy.cityPlaceholder}
                    maxLength={80}
                    className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="revenue-scout-icp"
                  className="text-[11px] font-medium text-agentos-muted"
                >
                  {copy.icpLabel}
                </label>
                <input
                  id="revenue-scout-icp"
                  value={icpCount}
                  onChange={(event) => setIcpCount(event.target.value)}
                  inputMode="numeric"
                  placeholder="0"
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] tabular-nums text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 sm:max-w-[200px]"
                />
                <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">{copy.icpHint}</p>
              </div>

              <div>
                <label
                  htmlFor="revenue-scout-note"
                  className="text-[11px] font-medium text-agentos-muted"
                >
                  {copy.noteLabel}
                </label>
                <textarea
                  id="revenue-scout-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={copy.notePlaceholder}
                  maxLength={300}
                  rows={2}
                  className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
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
                  <Play size={14} strokeWidth={2.2} aria-hidden="true" />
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
