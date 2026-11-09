'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Play, X } from 'lucide-react';
import { ThinkingOrb } from '../ThinkingOrb';
import { useState, type FormEvent } from 'react';

import type { AgentSummary, CrawlerBrief } from '@/lib/agents/types';
import { useAdminI18n } from '../i18n';

/**
 * Бриф «Краулера базы» перед запуском.
 *
 * Роль не модель, а браузер: ей нужен поисковый запрос и сколько карточек
 * разобрать. Без входа краулер взял бы дефолт из CLI («стоматология Тбилиси»),
 * и админ не понял бы, почему в базе чужие клиники.
 *
 * Потолок лимита — 20, и он продублирован здесь намеренно. Сервер режет по той
 * же границе (`crawlerBriefSchema`), но клиентская проверка нужна, чтобы ошибка
 * появлялась до запуска: прогон идёт минуты, и узнать о неверном лимите в конце
 * — потерянное время, а не сообщение об ошибке.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape и возврат фокуса. `agent`
 * всегда не-null: родитель рендерит компонент только для выбранного агента,
 * поэтому поля не переживают закрытие.
 */
export default function CrawlerBriefModal({
  agent,
  runningId,
  onClose,
  onSubmit,
}: {
  agent: AgentSummary;
  /** id агента, который уже выполняется: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  onSubmit: (agent: AgentSummary, brief: CrawlerBrief) => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.crawler;

  const [query, setQuery] = useState(copy.defaultQuery);
  const [limit, setLimit] = useState('10');
  const [error, setError] = useState('');

  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBlocked) return;

    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 3) {
      setError(copy.invalidQuery);
      return;
    }

    const parsedLimit = Number(limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 20) {
      setError(copy.invalidLimit);
      return;
    }

    setError('');
    onSubmit(agent, { query: trimmedQuery, limit: parsedLimit });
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

              <div>
                <label htmlFor="crawler-query" className="text-[11px] font-medium text-agentos-muted">
                  {copy.queryLabel}
                </label>
                <input
                  id="crawler-query"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={copy.queryPlaceholder}
                  maxLength={120}
                  autoFocus
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              <div>
                <label htmlFor="crawler-limit" className="text-[11px] font-medium text-agentos-muted">
                  {copy.limitLabel}
                </label>
                <input
                  id="crawler-limit"
                  value={limit}
                  onChange={(event) => setLimit(event.target.value)}
                  inputMode="numeric"
                  min={1}
                  max={20}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] tabular-nums text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 sm:max-w-[200px]"
                />
                <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">{copy.limitHint}</p>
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
