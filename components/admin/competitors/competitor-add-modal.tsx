'use client';

/**
 * Модалка добавления конкурента.
 *
 * Проверка URL двухступенчатая: здесь — синхронная политика `assertPublicHttpUrl`
 * (протокол, домен, приватные литералы), чтобы ошибка была видна до запроса;
 * окончательную SSRF-проверку с DNS делает сервер в момент чтения страниц.
 *
 * Ответ 409 с `competitorId` — не ошибка ввода: конкурент уже есть, и модалка
 * обязана предложить открыть его, а не просить «ввести другой адрес».
 */

import * as Dialog from '@radix-ui/react-dialog';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { addAdminCompetitor } from '@/lib/admin/client';
import { normalizeCompetitorUrl } from '@/lib/competitors/types';
import { assertPublicHttpUrl, IntegrationUrlError } from '@/lib/integrations/url-policy';

import { useAdminI18n } from '../i18n';
import { ThinkingOrb } from '../ThinkingOrb';

export interface CompetitorAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** `runId` уже поставлен в фон: панель обновит карточку поллингом. */
  onCreated: (competitorId: string, runId: string) => void;
}

const MAX_URL = 500;

function validateUrl(raw: string): string | null {
  const normalized = normalizeCompetitorUrl(raw);
  if (!normalized) return 'Укажите домен, например competitor.ge';
  try {
    assertPublicHttpUrl(normalized);
    return null;
  } catch (error) {
    if (error instanceof IntegrationUrlError) return error.message;
    return 'Некорректный адрес сайта';
  }
}

export default function CompetitorAddModal({
  isOpen,
  onClose,
  onCreated,
}: CompetitorAddModalProps) {
  const { lang, t } = useAdminI18n();
  const copy = t.competitors;

  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [segment, setSegment] = useState('');
  const [tags, setTags] = useState('');
  const [notes, setNotes] = useState('');
  const [urlError, setUrlError] = useState('');
  const [formError, setFormError] = useState('');
  const [duplicateId, setDuplicateId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setUrl('');
    setName('');
    setSegment('');
    setTags('');
    setNotes('');
    setUrlError('');
    setFormError('');
    setDuplicateId('');
  }

  function close() {
    if (submitting) return;
    reset();
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const normalized = normalizeCompetitorUrl(url);
    const validation = validateUrl(url);
    if (validation || !normalized) {
      setUrlError(validation ?? 'Укажите домен');
      return;
    }

    setUrlError('');
    setFormError('');
    setDuplicateId('');
    setSubmitting(true);

    try {
      const result = await addAdminCompetitor({
        url: normalized,
        name: name.trim() || undefined,
        segment: segment.trim() || undefined,
        tags: tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        notes: notes.trim() || undefined,
        lang,
      });

      if (!result.ok) {
        if (result.code === 'DUPLICATE' && result.competitorId) {
          setFormError(copy.duplicate);
          setDuplicateId(result.competitorId);
        } else if (result.code === 'LIMIT_REACHED') {
          setFormError(copy.limit);
        } else if (result.fields?.url) {
          setUrlError(result.fields.url);
        } else {
          setFormError(result.error || copy.launchFailed);
        }
        return;
      }

      onCreated(result.competitor.id, result.runId);
      reset();
      onClose();
    } catch {
      setFormError(copy.launchFailed);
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
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-lift focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-eyebrow uppercase text-agentos-subtle">{copy.heading}</p>
              <Dialog.Title className="mt-1 text-h3 text-agentos-ink">
                {copy.addTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[420px] text-small text-agentos-muted">
                {copy.addDescription}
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
              <div>
                <label htmlFor="competitor-url" className="text-caption font-medium text-agentos-muted">
                  {copy.urlLabel}
                </label>
                <input
                  id="competitor-url"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setUrlError('');
                  }}
                  onBlur={() => {
                    if (url.trim()) setUrlError(validateUrl(url) ?? '');
                  }}
                  placeholder={copy.urlPlaceholder}
                  maxLength={MAX_URL}
                  inputMode="url"
                  autoComplete="url"
                  autoFocus
                  aria-invalid={Boolean(urlError)}
                  aria-describedby={urlError ? 'competitor-url-error' : 'competitor-url-hint'}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
                {urlError ? (
                  <p id="competitor-url-error" role="alert" className="mt-1 text-meta text-agentos-downText">
                    {urlError}
                  </p>
                ) : (
                  <p id="competitor-url-hint" className="mt-1 text-meta text-agentos-subtle">
                    {copy.urlHint}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="competitor-name" className="text-caption font-medium text-agentos-muted">
                    {copy.nameLabel}
                  </label>
                  <input
                    id="competitor-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={copy.namePlaceholder}
                    maxLength={120}
                    className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                  />
                </div>
                <div>
                  <label htmlFor="competitor-segment" className="text-caption font-medium text-agentos-muted">
                    {copy.segmentLabel}
                  </label>
                  <input
                    id="competitor-segment"
                    value={segment}
                    onChange={(event) => setSegment(event.target.value)}
                    placeholder={copy.segmentPlaceholder}
                    maxLength={80}
                    className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="competitor-tags" className="text-caption font-medium text-agentos-muted">
                  {copy.tagsLabel}
                </label>
                <input
                  id="competitor-tags"
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder={copy.tagsPlaceholder}
                  maxLength={200}
                  className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              <div>
                <label htmlFor="competitor-notes" className="text-caption font-medium text-agentos-muted">
                  {copy.notesLabel}
                </label>
                <textarea
                  id="competitor-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={copy.notesPlaceholder}
                  maxLength={500}
                  rows={2}
                  className="mt-1.5 w-full resize-none rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
                />
              </div>

              {formError ? (
                <p role="alert" className="text-small text-agentos-downText">
                  {formError}
                  {duplicateId ? (
                    <a
                      href={`/admin/competitors/${duplicateId}`}
                      className="ml-2 underline underline-offset-2 hover:text-agentos-ink"
                    >
                      {copy.open}
                    </a>
                  ) : null}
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
                  <ThinkingOrb state="searching" size={20} label={copy.add} decorative />
                ) : (
                  <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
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
