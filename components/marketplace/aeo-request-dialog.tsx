'use client';

import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Send, X } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import { GlassPanel } from '@/components/ui/glass';
import type { EntitlementDto } from '@/lib/marketplace/api-types';
import { cn } from '@/lib/utils';

import { aeoRequestCopy, type AeoRequestLang } from './aeo-request-copy';

/**
 * Бриф на AEO-аудит для assisted-товара.
 *
 * Почему не запуск: прогон AEO — это несколько сетевых запросов, LLM-проба и
 * PDF, который проверяет человек. Клиент покупает аудит, оставляет сайт и
 * конкурентов, а студия прогоняет его в админке и отправляет результат.
 * Кнопка «Запустить» здесь была бы ложью: self-serve AEO не отдаёт клиенту
 * готовый отчёт.
 *
 * Форма не создаёт заказ и не списывает кредиты: доступ уже куплен. Она
 * отправляет бриф в `/api/dashboard/marketplace/aeo-request`, который проверяет
 * entitlement и уведомляет студию в Telegram.
 */

type Phase = 'idle' | 'sending' | 'done' | 'error';

/** Клиентская проверка: сервер всё равно нормализует адрес через url-policy. */
function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function looksLikeSite(value: string): boolean {
  try {
    const url = new URL(normalizeUrl(value));
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}

function splitCompetitors(value: string): string[] {
  return value
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map(normalizeUrl)
    .slice(0, 3);
}

export default function AeoRequestDialog({
  agent,
  lang,
  open,
  onOpenChange,
  defaultUrl = '',
}: {
  agent: EntitlementDto;
  lang: AeoRequestLang;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Домен из настроек аккаунта: чаще всего это и есть сайт аудита. */
  defaultUrl?: string;
}) {
  const copy = aeoRequestCopy(lang);
  const urlId = useId();
  const competitorsId = useId();
  const noteId = useId();

  const [url, setUrl] = useState(defaultUrl);
  const [competitors, setCompetitors] = useState('');
  const [note, setNote] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [reportId, setReportId] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === 'sending') return;

    if (!url.trim()) {
      setError(copy.errorRequired);
      setPhase('error');
      return;
    }
    if (!looksLikeSite(url)) {
      setError(copy.errorUrl);
      setPhase('error');
      return;
    }

    setPhase('sending');
    setError('');

    try {
      const response = await fetch('/api/dashboard/marketplace/aeo-request/', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          url: normalizeUrl(url),
          competitors: splitCompetitors(competitors),
          note: note.trim(),
          // Товар, с карточки которого пришёл бриф: у аккаунта может быть
          // несколько разовых покупок, и заявка не должна расходовать чужую.
          productSlug: agent.product.slug,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; notified?: boolean; reportId?: string }
        | null;

      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? copy.errorGeneric);
        setPhase('error');
        return;
      }

      setSavedOnly(payload.notified === false);
      setReportId(payload.reportId ?? '');
      setPhase('done');
    } catch {
      setError(copy.errorGeneric);
      setPhase('error');
    }
  }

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
                <Dialog.Title className="mt-1 text-h3 text-agentos-ink">{copy.title}</Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[430px] text-small text-agentos-muted">
                  {copy.lead}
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

            {phase === 'done' ? (
              <div className="px-5 py-5" aria-live="polite">
                <p className="flex items-center gap-2 text-ui font-medium text-agentos-ink">
                  <Check size={16} strokeWidth={2} className="text-agentos-up" aria-hidden="true" />
                  {copy.successTitle}
                </p>
                <p className="mt-2 text-small text-agentos-muted">{copy.successText}</p>
                {savedOnly ? (
                  <p className="mt-3 rounded-control border border-agentos-warn/40 bg-agentos-warn/5 px-3 py-2 text-small text-agentos-warn">
                    {copy.savedOnly}
                  </p>
                ) : null}
                {reportId ? (
                  <Link
                    href={`/dashboard/aeo/${reportId}`}
                    onClick={() => onOpenChange(false)}
                    className="mt-4 inline-flex h-9 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg px-3.5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                  >
                    {copy.openReport}
                  </Link>
                ) : null}
                <div className="mt-5 flex justify-end">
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
                  <div>
                    <label htmlFor={urlId} className="text-meta font-medium text-agentos-muted">
                      {copy.urlLabel}
                    </label>
                    <input
                      id={urlId}
                      name="url"
                      /*
                       * `type="text"`, а не `type="url"`: клиент часто вводит
                       * `clinic.ge`, а нативная валидация URL не пропускает
                       * адрес без схемы и молча блокирует submit. Схему
                       * добавляет `normalizeUrl`, сервер проверяет публичность.
                       */
                      type="text"
                      inputMode="url"
                      autoComplete="url"
                      value={url}
                      onChange={(event) => {
                        setUrl(event.target.value);
                        if (phase === 'error') setPhase('idle');
                      }}
                      placeholder={copy.urlPlaceholder}
                      maxLength={500}
                      required
                      disabled={phase === 'sending'}
                      aria-invalid={phase === 'error' || undefined}
                      className="mt-1.5 block h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-ui text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={competitorsId}
                      className="text-meta font-medium text-agentos-muted"
                    >
                      {copy.competitorsLabel}
                    </label>
                    <textarea
                      id={competitorsId}
                      name="competitors"
                      value={competitors}
                      onChange={(event) => setCompetitors(event.target.value)}
                      placeholder={copy.competitorsPlaceholder}
                      rows={2}
                      maxLength={1600}
                      disabled={phase === 'sending'}
                      className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                    />
                    <p className="mt-1 text-meta text-agentos-subtle">{copy.competitorsHint}</p>
                  </div>

                  <div>
                    <label htmlFor={noteId} className="text-meta font-medium text-agentos-muted">
                      {copy.noteLabel}
                    </label>
                    <textarea
                      id={noteId}
                      name="note"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder={copy.notePlaceholder}
                      rows={3}
                      maxLength={1000}
                      disabled={phase === 'sending'}
                      className="mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                    />
                  </div>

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
                    </div>
                  ) : null}
                </div>

                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line/60 px-5 py-3">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      disabled={phase === 'sending'}
                      className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-3 text-ui font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                    >
                      {copy.cancel}
                    </button>
                  </Dialog.Close>
                  <button
                    type="submit"
                    disabled={phase === 'sending'}
                    aria-busy={phase === 'sending'}
                    className={cn(
                      'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60',
                    )}
                  >
                    {phase === 'sending' ? (
                      <ThinkingOrb state="working" size={20} label={copy.sending} />
                    ) : (
                      <Send size={14} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {phase === 'sending' ? copy.sending : copy.submit}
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
