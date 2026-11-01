'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, Loader2, Play, Plus, Search, Trash2, X } from 'lucide-react';

import {
  createAdminPromptbook,
  deleteAdminPromptbook,
  fetchAdminPromptbooks,
  runAdminPromptbook,
  updateAdminPromptbook,
} from '@/lib/admin/client';
import type { Promptbook, PromptbookStorage } from '@/lib/promptbooks/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Промптбуки: библиотека статических системных промптов.
 *
 * MVP-контракт: список слева, редактор справа. Кнопка «Копировать» отдаёт текст
 * в буфер без сервера; «Запустить» — единственный платный вызов (модель
 * получает промпт как system, материал — как данные, см. API-роут).
 *
 * Загрузка ленивая, как у остальных панелей: панель остаётся смонтированной
 * (`hidden`), но запрос уходит только когда вкладку открыли.
 *
 * `storage === 'file'` значит, что миграция 050 не применена: панель работает,
 * но правки живут в файле. Это честное предупреждение, а не ошибка — вкладка
 * не должна ломаться до применения SQL.
 */

const FIELD_CLASS =
  'mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink';
const PRIMARY_CLASS =
  'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[6px] bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-80 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';
const SECONDARY_CLASS =
  'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';
const DANGER_CLASS =
  'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-agentos-downLine bg-agentos-downSoft px-3 text-[12px] font-medium text-agentos-down transition-colors hover:opacity-80 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';

/**
 * Копирование в буфер.
 *
 * `navigator.clipboard` доступен только в secure context (https или localhost).
 * На http-стендах он молча отсутствует, поэтому второй путь — временный
 * textarea + `execCommand('copy')`: старый способ, но единственный, который
 * работает без HTTPS.
 */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Падение Clipboard API — пробуем fallback ниже.
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

export default function PromptbooksPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();

  const [promptbooks, setPromptbooks] = useState<Promptbook[]>([]);
  const [storage, setStorage] = useState<PromptbookStorage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [query, setQuery] = useState('');
  /** null — показываем все категории. */
  const [category, setCategory] = useState<string | null>(null);

  /** null — либо ещё ничего не выбрано, либо черновик нового промпта. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [categoryDraft, setCategoryDraft] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [copied, setCopied] = useState(false);

  const [runOpen, setRunOpen] = useState(false);
  const [runInput, setRunInput] = useState('');
  const [running, setRunning] = useState(false);
  const [runOutput, setRunOutput] = useState('');
  const [runProvider, setRunProvider] = useState('');
  const [runError, setRunError] = useState('');
  const [runCopied, setRunCopied] = useState(false);

  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runCopyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (runCopyTimer.current) clearTimeout(runCopyTimer.current);
    },
    [],
  );

  const selectPromptbook = useCallback((promptbook: Promptbook) => {
    setCreating(false);
    setSelectedId(promptbook.id);
    setTitle(promptbook.title);
    setCategoryDraft(promptbook.category);
    setContent(promptbook.content);
    setError('');
    setNotice('');
    setCopied(false);
  }, []);

  const startCreate = useCallback(() => {
    setCreating(true);
    setSelectedId(null);
    setTitle('');
    setCategoryDraft('');
    setContent('');
    setError('');
    setNotice('');
    setCopied(false);
  }, []);

  // Начальная загрузка: без синхронного setState в теле эффекта (правило
  // react-hooks/set-state-in-effect), поэтому запрос и разбор — в then.
  useEffect(() => {
    if (!active || loaded) return;
    let cancelled = false;

    void fetchAdminPromptbooks().then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        setLoading(false);
        return;
      }

      setPromptbooks(result.promptbooks);
      setStorage(result.storage);
      setLoaded(true);
      setLoading(false);

      const first = result.promptbooks[0];
      if (first) {
        setSelectedId(first.id);
        setTitle(first.title);
        setCategoryDraft(first.category);
        setContent(first.content);
      } else {
        setCreating(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [active, loaded]);

  const categories = useMemo(() => {
    const unique = new Set(promptbooks.map((promptbook) => promptbook.category));
    return Array.from(unique).sort((left, right) => left.localeCompare(right));
  }, [promptbooks]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return promptbooks.filter((promptbook) => {
      if (category && promptbook.category !== category) return false;
      if (!needle) return true;
      return (
        promptbook.title.toLowerCase().includes(needle) ||
        promptbook.content.toLowerCase().includes(needle)
      );
    });
  }, [promptbooks, category, query]);

  async function handleSave() {
    if (busy) return;
    if (!title.trim()) {
      setError(t.promptbooks.titleRequired);
      return;
    }
    if (!content.trim()) {
      setError(t.promptbooks.contentRequired);
      return;
    }

    setBusy('save');
    setError('');
    setNotice('');

    const payload = {
      title: title.trim(),
      category: categoryDraft.trim(),
      content: content.trim(),
    };

    const result = selectedId
      ? await updateAdminPromptbook(selectedId, payload)
      : await createAdminPromptbook(payload);

    setBusy(null);

    if (!result.ok) {
      setError(t.errors.map(result.error) || t.promptbooks.saveError);
      return;
    }

    // Сохранённая строка могла прийти с серверной категорией (нормализация):
    // показываем именно её, а не то, что осталось в поле ввода.
    selectPromptbook(result.promptbook);
    setPromptbooks((rows) => [
      result.promptbook,
      ...rows.filter((row) => row.id !== result.promptbook.id),
    ]);
    setNotice(t.promptbooks.saved);
  }

  async function handleDelete() {
    if (!selectedId || busy) return;
    const current = promptbooks.find((promptbook) => promptbook.id === selectedId);
    if (!current) return;
    if (!window.confirm(t.promptbooks.deleteConfirm(current.title))) return;

    setBusy('delete');
    setError('');
    setNotice('');

    const result = await deleteAdminPromptbook(selectedId);
    setBusy(null);

    if (!result.ok) {
      setError(result.error ? t.errors.map(result.error) : t.promptbooks.deleteError);
      return;
    }

    const remaining = promptbooks.filter((promptbook) => promptbook.id !== selectedId);
    setPromptbooks(remaining);
    if (remaining[0]) selectPromptbook(remaining[0]);
    else startCreate();
    setNotice(t.promptbooks.deleteNotice);
  }

  async function handleCopy() {
    const ok = await copyToClipboard(content);
    if (!ok) {
      setError(t.promptbooks.copyError);
      return;
    }
    setError('');
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  function openRun() {
    if (!selectedId) return;
    setRunOpen(true);
    setRunInput('');
    setRunOutput('');
    setRunProvider('');
    setRunError('');
    setRunCopied(false);
  }

  async function handleRun() {
    if (!selectedId || running || !runInput.trim()) return;

    setRunning(true);
    setRunError('');
    setRunOutput('');
    setRunProvider('');

    const result = await runAdminPromptbook(selectedId, runInput.trim());

    setRunning(false);

    if (!result.ok) {
      setRunError(t.errors.map(result.error));
      return;
    }

    setRunProvider(result.provider);
    if (result.output.trim()) {
      setRunOutput(result.output);
    } else {
      setRunError(t.promptbooks.runEmpty);
    }
  }

  async function handleCopyOutput() {
    const ok = await copyToClipboard(runOutput);
    if (!ok) {
      setRunError(t.promptbooks.copyError);
      return;
    }
    setRunCopied(true);
    if (runCopyTimer.current) clearTimeout(runCopyTimer.current);
    runCopyTimer.current = setTimeout(() => setRunCopied(false), 2000);
  }

  const editorOpen = creating || selectedId !== null;

  return (
    <section aria-labelledby="admin-heading-promptbooks">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-promptbooks"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {t.promptbooks.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.promptbooks.subtitle}
          </p>
        </div>
        <button type="button" onClick={startCreate} className={PRIMARY_CLASS}>
          <Plus size={14} aria-hidden="true" />
          {t.promptbooks.newPrompt}
        </button>
      </div>

      {storage === 'file' && (
        <p
          role="status"
          className="mb-4 rounded-[6px] border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[12px] leading-[1.55] text-agentos-down"
        >
          {t.promptbooks.storageFile}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-[6px] border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[12.5px] text-agentos-down"
        >
          {error}
        </p>
      )}

      {notice && !error && (
        <p
          role="status"
          className="mb-4 rounded-[6px] border border-agentos-upLine bg-agentos-upSoft px-3 py-2 text-[12.5px] text-agentos-upText"
        >
          {notice}
        </p>
      )}

      {loading ? (
        <p className="inline-flex items-center gap-2 py-8 text-[13px] text-agentos-muted">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> {t.promptbooks.loading}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
            <div className="relative">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-faint"
              />
              <input
                type="search"
                aria-label={t.promptbooks.searchLabel}
                placeholder={t.promptbooks.searchPlaceholder}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg pl-8 pr-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={category === null}
                onClick={() => setCategory(null)}
                className={cn(
                  'inline-flex h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  category === null
                    ? 'border-agentos-ink bg-agentos-soft text-agentos-ink'
                    : 'border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
                )}
              >
                {t.promptbooks.allCategories}
              </button>
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={category === item}
                  onClick={() => setCategory(item)}
                  className={cn(
                    'inline-flex h-7 items-center whitespace-nowrap rounded-full border px-2.5 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                    category === item
                      ? 'border-agentos-ink bg-agentos-soft text-agentos-ink'
                      : 'border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
                  )}
                >
                  {item}
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-4 py-8 text-center">
                <p className="text-[13px] text-agentos-muted">{t.promptbooks.empty}</p>
                <p className="mt-1 text-[11.5px] leading-[1.55] text-agentos-subtle">
                  {t.promptbooks.emptyHint}
                </p>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {visible.map((promptbook) => (
                  <li key={promptbook.id}>
                    <button
                      type="button"
                      onClick={() => selectPromptbook(promptbook)}
                      aria-current={selectedId === promptbook.id ? 'true' : undefined}
                      className={cn(
                        'flex w-full min-w-0 flex-col gap-1 rounded-[8px] border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                        selectedId === promptbook.id
                          ? 'border-agentos-ink bg-agentos-soft'
                          : 'border-agentos-line bg-agentos-card hover:bg-agentos-soft/60',
                      )}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[12.5px] font-medium text-agentos-ink">
                          {promptbook.title}
                        </span>
                        <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 font-mono text-[10px] text-agentos-subtle">
                          {promptbook.category}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-[11.5px] leading-[1.5] text-agentos-muted">
                        {promptbook.content}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="min-w-0 rounded-[8px] border border-agentos-line bg-agentos-card p-4 sm:p-5">
            {!editorOpen ? (
              <p className="py-8 text-center text-[13px] text-agentos-muted">
                {t.promptbooks.selectHint}
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                  <label className="block text-[12px] text-agentos-muted">
                    {t.promptbooks.titleLabel}
                    <input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      placeholder={t.promptbooks.titlePlaceholder}
                      maxLength={120}
                      className={FIELD_CLASS}
                    />
                  </label>
                  <label className="block text-[12px] text-agentos-muted">
                    {t.promptbooks.categoryLabel}
                    <input
                      value={categoryDraft}
                      onChange={(event) => setCategoryDraft(event.target.value)}
                      placeholder={t.promptbooks.categoryPlaceholder}
                      maxLength={32}
                      className={cn(FIELD_CLASS, 'font-mono')}
                    />
                  </label>
                </div>

                <label className="block text-[12px] text-agentos-muted">
                  {t.promptbooks.contentLabel}
                  <textarea
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    placeholder={t.promptbooks.contentPlaceholder}
                    rows={14}
                    maxLength={20_000}
                    className={cn(
                      FIELD_CLASS,
                      'h-auto min-h-[220px] resize-y py-2 font-mono text-[12px] leading-[1.6]',
                    )}
                  />
                </label>
                <p className="text-[11px] leading-[1.55] text-agentos-subtle">
                  {t.promptbooks.contentHint}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={busy !== null}
                      className={PRIMARY_CLASS}
                    >
                      {busy === 'save' ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Check size={13} aria-hidden="true" />
                      )}
                      {busy === 'save' ? t.promptbooks.saving : t.promptbooks.save}
                    </button>
                    <button type="button" onClick={() => void handleCopy()} className={SECONDARY_CLASS}>
                      {copied ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        <Copy size={13} aria-hidden="true" />
                      )}
                      {copied ? t.promptbooks.copied : t.promptbooks.copy}
                    </button>
                    <button
                      type="button"
                      onClick={openRun}
                      disabled={!selectedId}
                      className={SECONDARY_CLASS}
                    >
                      <Play size={13} aria-hidden="true" />
                      {t.promptbooks.run}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={!selectedId || busy !== null}
                    className={DANGER_CLASS}
                  >
                    {busy === 'delete' ? (
                      <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 size={13} aria-hidden="true" />
                    )}
                    {t.promptbooks.delete}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {runOpen && (
        <Dialog.Root
          open
          onOpenChange={(open) => {
            if (!open) setRunOpen(false);
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40 backdrop-blur-[2px]" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
              <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
                <div className="min-w-0">
                  <Dialog.Title className="text-[17px] font-semibold leading-snug tracking-[-0.3px] text-agentos-ink">
                    {t.promptbooks.runTitle}
                  </Dialog.Title>
                  <Dialog.Description className="mt-1 text-[12px] leading-[1.55] text-agentos-muted">
                    {t.promptbooks.runSubtitle}
                  </Dialog.Description>
                </div>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label={t.common.close}
                    className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    <X size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </Dialog.Close>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <label className="block text-[12px] text-agentos-muted">
                  {t.promptbooks.runInputLabel}
                  <textarea
                    value={runInput}
                    onChange={(event) => setRunInput(event.target.value)}
                    placeholder={t.promptbooks.runInputPlaceholder}
                    rows={5}
                    maxLength={4_000}
                    className={cn(
                      FIELD_CLASS,
                      'h-auto resize-y py-2 text-[12.5px] leading-[1.6]',
                    )}
                  />
                </label>

                {runError && (
                  <p
                    role="alert"
                    className="mt-3 rounded-[6px] border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[12px] text-agentos-down"
                  >
                    {runError}
                  </p>
                )}

                {(running || runOutput) && (
                  <section className="mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                        {t.promptbooks.runResultLabel}
                      </h3>
                      <div className="flex items-center gap-2">
                        {runProvider && (
                          <span className="font-mono text-[10px] text-agentos-subtle">
                            {t.promptbooks.runProvider(runProvider)}
                          </span>
                        )}
                        {runOutput && (
                          <button
                            type="button"
                            onClick={() => void handleCopyOutput()}
                            className={SECONDARY_CLASS}
                          >
                            {runCopied ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <Copy size={13} aria-hidden="true" />
                            )}
                            {runCopied ? t.promptbooks.copied : t.promptbooks.runCopy}
                          </button>
                        )}
                      </div>
                    </div>

                    {running ? (
                      <p className="mt-2 inline-flex items-center gap-2 text-[13px] text-agentos-muted">
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        {t.promptbooks.running}
                      </p>
                    ) : (
                      <pre className="mt-2 max-h-[320px] overflow-y-auto whitespace-pre-wrap break-words rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[12px] leading-[1.6] text-agentos-ink">
                        {runOutput}
                      </pre>
                    )}
                  </section>
                )}
              </div>

              <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-agentos-line px-5 py-3">
                <Dialog.Close asChild>
                  <button type="button" className={SECONDARY_CLASS}>
                    {t.common.close}
                  </button>
                </Dialog.Close>
                <button
                  type="button"
                  onClick={() => void handleRun()}
                  disabled={running || !runInput.trim()}
                  className={PRIMARY_CLASS}
                >
                  {running ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Play size={13} aria-hidden="true" />
                  )}
                  {running ? t.promptbooks.running : t.promptbooks.runSubmit}
                </button>
              </footer>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </section>
  );
}
