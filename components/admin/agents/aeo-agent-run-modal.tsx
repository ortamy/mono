'use client';

/**
 * Модалка запуска AEO-Агента.
 *
 * Раньше форма жила внутри карточки и разворачивалась инлайн: карточка
 * растягивалась, высота строки сетки прыгала, а соседние агенты открывали
 * Radix-модалку. Теперь путь один для всех: кнопка на карточке открывает
 * диалог, форма уходит в портал и не влияет на сетку.
 *
 * Контракт повторяет бриф-модалки коллег (`CrawlerBriefModal` и др.):
 * Radix Dialog, фокус-трап, Escape, возврат фокуса, индикация `aria-busy`.
 * Отличие в том, что запуск идёт не через `runAdminAgent`, а в собственный
 * роут `/api/aeo-agent/run` — у AEO-Агента свой пайплайн (сайт + конкуренты).
 *
 * `agentId` здесь не уходит в API: адрес роута уже определяет агента. Проп
 * нужен как якорь для аналитики/e2e (`data-agent-id`) и чтобы вызывающая
 * сторона не забыла, чей это запуск.
 */

import * as Dialog from '@radix-ui/react-dialog';
import { Loader2, Play, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { useAdminI18n } from '../i18n';

/** Те же границы, что у роута: сервер режет по ним повторно. */
const MAX_URL = 500;
const MAX_COMPETITORS = 3;

function splitCompetitors(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, MAX_COMPETITORS);
}

export interface AeoAgentRunModalProps {
  isOpen: boolean;
  onClose: () => void;
  agentId: string;
  /** Вызывается с id созданного/уже идущего отчёта. */
  onSuccess: (reportId: string) => void;
}

export default function AeoAgentRunModal({
  isOpen,
  onClose,
  agentId,
  onSuccess,
}: AeoAgentRunModalProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;

  const [url, setUrl] = useState('');
  const [competitors, setCompetitors] = useState('');
  const [clientLabel, setClientLabel] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const site = url.trim();
    if (!site) {
      setError(copy.urlLabel);
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/aeo-agent/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url: site,
          competitors: splitCompetitors(competitors),
          ...(clientLabel.trim() ? { clientLabel: clientLabel.trim() } : {}),
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | { reportId?: string; error?: string }
        | null;

      // 409 — прогон по этому сайту уже идёт: это не ошибка, а другой вход
      // в тот же отчёт. Ведём пользователя туда же, куда ведёт успех.
      if ((response.ok || response.status === 409) && payload?.reportId) {
        onSuccess(payload.reportId);
        return;
      }

      setError(payload?.error || copy.launchFailed);
    } catch {
      setError(copy.launchFailed);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40 backdrop-blur-[2px]" />
        <Dialog.Content
          data-agent-id={agentId}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-lift focus:outline-none"
        >
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-eyebrow uppercase text-agentos-subtle">{copy.title}</p>
              <Dialog.Title className="mt-1 text-h3 text-agentos-ink">
                {copy.runTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[420px] text-small text-agentos-muted">
                {copy.description}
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
              <div>
                <label htmlFor="aeo-run-url" className="text-caption font-medium text-agentos-muted">
                  {copy.urlLabel}
                </label>
                <input
                  id="aeo-run-url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder={copy.urlPlaceholder}
                  maxLength={MAX_URL}
                  inputMode="url"
                  autoComplete="url"
                  autoFocus
                  required
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              <div>
                <label
                  htmlFor="aeo-run-competitors"
                  className="text-caption font-medium text-agentos-muted"
                >
                  {copy.competitorsLabel}
                </label>
                <input
                  id="aeo-run-competitors"
                  value={competitors}
                  onChange={(event) => setCompetitors(event.target.value)}
                  placeholder={copy.competitorsPlaceholder}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              <div>
                <label htmlFor="aeo-run-client" className="text-caption font-medium text-agentos-muted">
                  {copy.clientLabel}
                </label>
                <input
                  id="aeo-run-client"
                  value={clientLabel}
                  onChange={(event) => setClientLabel(event.target.value)}
                  placeholder={copy.clientPlaceholder}
                  maxLength={120}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              {error ? (
                <p role="alert" className="break-words text-small text-agentos-downText">
                  {error}
                </p>
              ) : null}
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line px-5 py-3">
              <Dialog.Close asChild>
                <button
                  type="button"
                  disabled={submitting}
                  className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {copy.cancel}
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Play size={16} strokeWidth={2.2} aria-hidden="true" />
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
