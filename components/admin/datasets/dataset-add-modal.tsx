'use client';

/**
 * Модалка нового микро-датасета.
 *
 * Валидация двухступенчатая: здесь — тот же `parseUrlFile`, что у CLI и
 * сервера, поэтому дубли, `http://`, пути и `#`-строки видны до запуска.
 * Окончательную длину/пустоту проверяет сервер, но модалка не даёт отправить
 * заведомо пустой список.
 *
 * 409 (уже идёт другой прогон) — не ошибка ввода: показываем отдельный текст,
 * а не «проверьте URL».
 */

import * as Dialog from '@radix-ui/react-dialog';
import { Plus, Upload, X } from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';

import { createAdminDataset } from '@/lib/admin/client';
import type { AdminDatasetSummary } from '@/lib/datasets/admin-types';
import { parseUrlFile } from '@/lib/datasets/parse-input';
import { nicheSlug } from '@/lib/datasets/slug';

import { useAdminI18n } from '../i18n';
import { ThinkingOrb } from '../ThinkingOrb';

const MAX_URLS = 500;

export interface DatasetAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (dataset: AdminDatasetSummary) => void;
}

export default function DatasetAddModal({ isOpen, onClose, onCreated }: DatasetAddModalProps) {
  const { t } = useAdminI18n();
  const copy = t.datasets;

  const [niche, setNiche] = useState('');
  const [urls, setUrls] = useState('');
  const [b2a, setB2a] = useState(true);
  const [concurrency, setConcurrency] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const parsed = useMemo(() => parseUrlFile(urls), [urls]);
  const tooMany = parsed.entries.length > MAX_URLS;
  const canSubmit =
    niche.trim().length > 0 && parsed.entries.length > 0 && !tooMany && !submitting;

  function reset() {
    setNiche('');
    setUrls('');
    setB2a(true);
    setConcurrency(5);
    setError('');
  }

  function close() {
    if (submitting) return;
    reset();
    onClose();
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setUrls((current) => (current.trim() ? `${current.trim()}\n${text}` : text));
    event.target.value = '';
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setError('');
    setSubmitting(true);

    try {
      const result = await createAdminDataset({
        niche: niche.trim(),
        urls,
        b2a,
        concurrency,
      });

      if (!result.ok) {
        setError(result.status === 409 ? copy.activeExists : result.error || copy.createFailed);
        return;
      }

      onCreated(result.dataset);
      reset();
      onClose();
    } catch {
      setError(copy.createFailed);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[620px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-lift focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-eyebrow uppercase text-agentos-subtle">Micro-datasets</p>
              <Dialog.Title className="mt-1 text-h3 text-agentos-ink">
                {copy.createTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[480px] text-small text-agentos-muted">
                {copy.createDescription}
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

          <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="dataset-niche" className="text-caption font-medium text-agentos-muted">
                    {copy.nicheLabel}
                  </label>
                  <input
                    id="dataset-niche"
                    value={niche}
                    onChange={(event) => {
                      setNiche(event.target.value);
                      setError('');
                    }}
                    placeholder={copy.nichePlaceholder}
                    maxLength={80}
                    autoFocus
                    className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                  />
                </div>
                <div>
                  <span className="text-caption font-medium text-agentos-muted">{copy.slugLabel}</span>
                  <p className="mt-1.5 flex h-10 items-center truncate rounded-control border border-dashed border-agentos-line bg-agentos-soft px-3 font-mono text-meta text-agentos-muted">
                    dataset-{nicheSlug(niche || 'niche')}.csv
                  </p>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="dataset-urls" className="text-caption font-medium text-agentos-muted">
                    {copy.urlsLabel}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 text-meta text-agentos-muted hover:text-agentos-ink">
                    <Upload size={13} strokeWidth={1.8} aria-hidden="true" />
                    {copy.upload}
                    <input
                      type="file"
                      accept=".txt,text/plain"
                      onChange={(event) => void readFile(event)}
                      className="sr-only"
                    />
                  </label>
                </div>
                <textarea
                  id="dataset-urls"
                  value={urls}
                  onChange={(event) => {
                    setUrls(event.target.value);
                    setError('');
                  }}
                  placeholder={copy.urlsPlaceholder}
                  rows={9}
                  spellCheck={false}
                  aria-describedby="dataset-urls-hint"
                  className="mt-1.5 w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 font-mono text-[12.5px] leading-[1.6] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                <p id="dataset-urls-hint" className="mt-1 text-meta text-agentos-subtle">
                  {copy.urlsHint}
                </p>

                <p className="mt-1.5 text-meta text-agentos-muted">
                  {copy.inputSummary(parsed.entries.length, parsed.skipped.length, parsed.warnings.length)}
                </p>
                {tooMany ? (
                  <p role="alert" className="mt-1 text-meta text-agentos-downText">
                    {copy.tooMany}
                  </p>
                ) : null}
                {parsed.entries.length === 0 && urls.trim() ? (
                  <p role="alert" className="mt-1 text-meta text-agentos-downText">
                    {copy.noUrls}
                  </p>
                ) : null}

                {parsed.warnings.length > 0 ? (
                  <details className="mt-2 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2">
                    <summary className="cursor-pointer text-meta font-medium text-agentos-muted">
                      {parsed.warnings.length} предупреждений
                    </summary>
                    <ul className="mt-1.5 space-y-1 text-meta text-agentos-subtle">
                      {parsed.warnings.slice(0, 8).map((warning) => (
                        <li key={`${warning.line}-${warning.message}`}>
                          строка {warning.line}: {warning.message}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2 text-small text-agentos-ink">
                  <input
                    type="checkbox"
                    checked={b2a}
                    onChange={(event) => setB2a(event.target.checked)}
                    className="h-4 w-4 rounded border-agentos-line text-agentos-ink focus:ring-agentos-ink/30"
                  />
                  {copy.b2aLabel}
                </label>
                <label className="inline-flex items-center gap-2 text-small text-agentos-muted">
                  {copy.concurrencyLabel}
                  <select
                    value={concurrency}
                    onChange={(event) => setConcurrency(Number(event.target.value))}
                    className="h-8 rounded-control border border-agentos-line bg-agentos-bg px-2 text-small text-agentos-ink focus:outline-none"
                  >
                    {[1, 3, 5, 8, 10].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="text-meta text-agentos-subtle">{copy.b2aHint}</p>

              {error ? (
                <p role="alert" className="text-small text-agentos-downText">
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
                disabled={!canSubmit}
                aria-busy={submitting}
                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <ThinkingOrb state="searching" size={20} label={copy.start} decorative />
                ) : (
                  <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                )}
                {submitting ? copy.starting : copy.start}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
