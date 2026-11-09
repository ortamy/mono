'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Check, CheckCircle2, CircleAlert, Paperclip, X, XCircle } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';
import type { Account } from '@/lib/accounts/types';
import { saveAccount } from '@/lib/accounts/browser';
import { localeTag } from '@/lib/i18n';
import {
  KNOWLEDGE_SECTION_IDS,
  analyzeKnowledge,
  hasKnowledgeHeadings,
  parseKnowledge,
  serializeKnowledge,
  splitLegacyKnowledge,
  type KnowledgeSectionId,
  type KnowledgeSections,
} from '@/lib/knowledge-health';
import { cn } from '@/lib/utils';
import { Card } from './ui';
import { KnowledgeReadinessCard } from './knowledge-readiness-card';
import { useDashboardI18n } from './i18n';

const MAX_KNOWLEDGE = 200_000;

type EditorMode = 'sections' | 'text';
type FileNotice = { tone: 'ok' | 'error'; text: string };
type Toast = { tone: 'ok' | 'error'; text: string };

interface EditorState {
  mode: EditorMode;
  sections: KnowledgeSections;
  text: string;
  /** Снимок последнего сохранённого текста, а не исходный текст. */
  saved: string;
}

interface KnowledgePanelProps {
  account: Account | null;
  /** Обновить снимок аккаунта после сохранения: шапка кабинета тоже показывает данные. */
  onSaved: () => void | Promise<unknown>;
}

/**
 * Сравнение разделов с сохранённым текстом.
 *
 * Сравниваем содержимое, а не сырые строки: `serializeKnowledge` расставляет
 * заголовки и нормализует пустые строки, и без этого переключение режима
 * «По разделам → Текст → По разделам» показывало бы «есть несохранённые
 * изменения» там, где их нет.
 */
function sameAsSaved(sections: KnowledgeSections, saved: string): boolean {
  const reference = parseKnowledge(saved);
  const keys: Array<keyof KnowledgeSections> = [...KNOWLEDGE_SECTION_IDS, 'extra'];
  return keys.every((key) => (sections[key] ?? '').trim() === (reference[key] ?? '').trim());
}

function editorFrom(knowledge: string): EditorState {
  return {
    mode: 'sections',
    sections: parseKnowledge(knowledge),
    text: knowledge,
    saved: knowledge,
  };
}

/**
 * База знаний клиента: структурированный редактор разделов + карточка готовности.
 *
 * Пришёл на смену одному большому текстовому полю. Причина не косметическая:
 * консьерж отвечает только тем, что написано в базе, и «пустое поле» не говорило
 * клиенту, чего именно не хватает — цен, часов или способа записаться. Теперь
 * каждый раздел — отдельное поле, а оценка считается по факту текста.
 *
 * Текст по-прежнему уходит в `account.knowledge` одной строкой с Markdown-
 * заголовками: это контракт виджета (`app/api/widget/chat/route.ts`,
 * `lib/agents/tenant.ts`), и менять его ради формы нельзя. Поэтому структура —
 * представление, а не новое хранилище; переключение в режим «Текст» показывает
 * ровно то, что уйдёт на сервер.
 */
export function KnowledgePanel({ account, onSaved }: KnowledgePanelProps) {
  const { t, lang } = useDashboardI18n();
  const [editor, setEditor] = useState<EditorState>(() => editorFrom(account?.knowledge ?? ''));
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [fileNotice, setFileNotice] = useState<FileNotice | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fieldRefs = useRef<Record<KnowledgeSectionId, HTMLTextAreaElement | null>>({
    services: null,
    prices: null,
    hours: null,
    contacts: null,
  });

  // Аккаунт приходит асинхронно: подхватываем базу знаний, когда он загрузился,
  // но не затираем то, что пользователь уже начал печатать.
  useEffect(() => {
    if (!account) return;
    if (dirty) return;
    const next = account.knowledge ?? '';
    // Синхронизация с асинхронным внешним источником: это не каскадный рендер,
    // а единственный момент, когда база знаний аккаунта стала доступна.
    // Режим сохраняем: обновление снимка после сохранения не должно
    // перебрасывать клиента из «Текста» обратно в разделы.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditor((current) => ({ ...editorFrom(next), mode: current.mode }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id, account?.knowledge]);

  // Тост сам уходит через несколько секунд; при новом сохранении таймер
  // перезапускается, потому что меняется объект toast.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Предупреждаем о несохранённом тексте при уходе со страницы: набранный
  // прайс-лист — единственная ручная работа в кабинете, терять её нельзя.
  useEffect(() => {
    if (!dirty) return;

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const composed = editor.mode === 'sections' ? serializeKnowledge(editor.sections, lang) : editor.text;

  // Оценка считается по черновику: клиент видит, как растёт готовность, пока
  // печатает, и не должен сохранять текст, чтобы «проверить».
  const health = useMemo(
    () => analyzeKnowledge(editor.mode === 'sections' ? editor.sections : parseKnowledge(editor.text)),
    [editor.mode, editor.sections, editor.text],
  );

  /**
   * Сохранение базы знаний в аккаунт: lib/accounts/browser.ts сам выбирает
   * серверный роут или мок-режим. Время форматируется только после успеха,
   * иначе SSR и клиент разошлись бы в разметке. Локаль времени берётся из
   * текущего языка кабинета: «14:05» и «2:05 PM» — одно и то же событие.
   */
  async function save() {
    if (saving || !dirty) return;

    setSaving(true);
    setToast(null);

    try {
      await saveAccount({ knowledge: composed });
      setEditor((current) => ({ ...current, saved: composed }));
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString(localeTag(lang), { hour: '2-digit', minute: '2-digit' }));
      setFileNotice(null);
      setToast({ tone: 'ok', text: t.knowledge.toastSaved });
      await onSaved();
    } catch {
      setToast({ tone: 'error', text: t.knowledge.toastSaveError });
    } finally {
      setSaving(false);
    }
  }

  function writeSection(id: KnowledgeSectionId, value: string) {
    const next: KnowledgeSections = { ...editor.sections, [id]: value };
    setEditor({ ...editor, sections: next });
    setDirty(!sameAsSaved(next, editor.saved));
  }

  function writeExtra(value: string) {
    const next: KnowledgeSections = { ...editor.sections, extra: value };
    setEditor({ ...editor, sections: next });
    setDirty(!sameAsSaved(next, editor.saved));
  }

  function writeText(value: string) {
    setEditor({ ...editor, text: value });
    setDirty(value !== editor.saved);
  }

  /** Переключение режима переносит данные, а не сбрасывает их. */
  function switchMode(next: EditorMode) {
    if (next === editor.mode) return;

    if (next === 'text') {
      const text = serializeKnowledge(editor.sections, lang);
      setEditor({ ...editor, mode: 'text', text });
      setDirty(!sameAsSaved(editor.sections, editor.saved));
      return;
    }

    const sections = parseKnowledge(editor.text);
    setEditor({ ...editor, mode: 'sections', sections });
    setDirty(!sameAsSaved(sections, editor.saved));
  }

  /**
   * Разложить текст по разделам. Действие по кнопке, а не автоматом: угадывание
   * не должно менять чужой текст без спроса.
   */
  function applySplit(source: string) {
    const sections = splitLegacyKnowledge(source);
    setEditor({ ...editor, mode: 'sections', sections });
    setDirty(!sameAsSaved(sections, editor.saved));
    setToast({ tone: 'ok', text: t.knowledge.splitDone });
  }

  function splitText() {
    applySplit(editor.text);
  }

  /** Клик по «не хватает» в карточке готовности ведёт в нужное поле. */
  function focusSection(id: KnowledgeSectionId) {
    if (editor.mode !== 'sections') {
      const sections = parseKnowledge(editor.text);
      setEditor({ ...editor, mode: 'sections', sections });
      setDirty(!sameAsSaved(sections, editor.saved));
      window.setTimeout(() => fieldRefs.current[id]?.focus(), 0);
      return;
    }

    const field = fieldRefs.current[id];
    if (!field) return;
    field.scrollIntoView({ block: 'center', behavior: 'smooth' });
    field.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void save();
    }
  }

  /**
   * TXT читаем целиком через File.text(). PDF браузер не отдаёт как текст,
   * а тянуть pdf.js ради кабинета не хочется: честно просим TXT.
   *
   * В режиме разделов загруженный файл раскладывается по полям: клиент видит
   * результат в форме до сохранения и может поправить.
   */
  async function loadFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setFileNotice({ tone: 'error', text: t.knowledge.toastTooBig });
      return;
    }

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) {
      setFileNotice({ tone: 'error', text: t.knowledge.toastPdf });
      return;
    }

    try {
      const text = await file.text();
      if (!text.trim()) {
        setFileNotice({ tone: 'error', text: t.knowledge.toastEmpty });
        return;
      }

      const trimmed = text.slice(0, MAX_KNOWLEDGE);
      setFileNotice({
        tone: 'ok',
        text: t.knowledge.toastLoaded(file.name, t.knowledge.fileSize(file.size)),
      });

      if (editor.mode === 'sections') {
        const sections = splitLegacyKnowledge(trimmed);
        setEditor({ ...editor, sections });
        setDirty(!sameAsSaved(sections, editor.saved));
        return;
      }

      setEditor({ ...editor, text: trimmed });
      setDirty(trimmed !== editor.saved);
      textareaRef.current?.focus();
    } catch {
      setFileNotice({ tone: 'error', text: t.knowledge.toastReadError });
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Сбрасываем значение, иначе повторный выбор того же файла не вызовет change.
    event.target.value = '';
    if (file) void loadFile(file);
  }

  // Считаем именно содержимое, без служебных заголовков: клиенту важно,
  // сколько он написал, а не сколько символов занимает разметка.
  const charCount =
    editor.mode === 'sections'
      ? KNOWLEDGE_SECTION_IDS.reduce(
          (sum, id) => sum + editor.sections[id].trim().length,
          editor.sections.extra.trim().length,
        )
      : editor.text.trim().length;
  const canSplit = editor.mode === 'text' && editor.text.trim().length > 0 && !hasKnowledgeHeadings(editor.text);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">{t.knowledge.title}</h2>
            <p className="mt-1 max-w-[460px] text-[13px] leading-[1.55] text-agentos-muted">
              {t.knowledge.subtitle}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
              <span
                className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-agentos-ink' : 'bg-agentos-up')}
                aria-hidden="true"
              />
              {dirty ? t.knowledge.dirty : t.knowledge.saved}
            </span>
            <span
              title={t.knowledge.healthAria}
              className="rounded-full border border-agentos-line bg-agentos-soft px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-agentos-graphite"
            >
              {health.score}%
            </span>
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6">
          <div
            role="group"
            aria-label={t.knowledge.modeAria}
            className="mb-4 inline-flex rounded-control border border-agentos-line bg-agentos-bg p-0.5"
          >
            <button
              type="button"
              aria-pressed={editor.mode === 'sections'}
              onClick={() => switchMode('sections')}
              className={cn(
                'h-8 rounded-[4px] px-3 text-[12px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                editor.mode === 'sections'
                  ? 'border border-agentos-line bg-agentos-card text-agentos-ink'
                  : 'border border-transparent text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {t.knowledge.modeSections}
            </button>
            <button
              type="button"
              aria-pressed={editor.mode === 'text'}
              onClick={() => switchMode('text')}
              className={cn(
                'h-8 rounded-[4px] px-3 text-[12px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                editor.mode === 'text'
                  ? 'border border-agentos-line bg-agentos-card text-agentos-ink'
                  : 'border border-transparent text-agentos-muted hover:text-agentos-ink',
              )}
            >
              {t.knowledge.modeText}
            </button>
          </div>

          {editor.mode === 'sections' ? (
            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                {t.knowledge.sectionsLabel}
              </p>

              <div className="space-y-3">
                {KNOWLEDGE_SECTION_IDS.map((id) => {
                  const value = editor.sections[id];
                  const sectionState = health.sections.find((section) => section.id === id);
                  return (
                    <div key={id}>
                      <label
                        htmlFor={`knowledge-${id}`}
                        className="mb-1.5 flex items-baseline justify-between gap-2"
                      >
                        <span className="text-[12px] font-medium text-agentos-ink">
                          {t.knowledge.sectionLabels[id]}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-agentos-subtle">
                          {t.knowledge.chars(value.trim().length)}
                          {sectionState?.status === 'detected' && ` · ${t.knowledge.statusDetected}`}
                        </span>
                      </label>
                      <textarea
                        id={`knowledge-${id}`}
                        ref={(node) => {
                          fieldRefs.current[id] = node;
                        }}
                        value={value}
                        rows={3}
                        onChange={(event) => writeSection(id, event.target.value)}
                        onKeyDown={handleKeyDown}
                        aria-describedby={`knowledge-${id}-hint`}
                        placeholder={t.knowledge.sectionPlaceholders[id]}
                        className="min-h-[84px] w-full resize-y rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-2.5 text-[14px] leading-[1.7] text-agentos-ink outline-none transition-colors duration-200 placeholder:text-agentos-subtle focus:border-agentos-graphite focus:bg-agentos-card focus-visible:ring-2 focus-visible:ring-agentos-ink/10"
                      />
                      <p id={`knowledge-${id}-hint`} className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
                        {t.knowledge.sectionHints[id]}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Старый текст без заголовков попадает в «Дополнительно», и без
                  этой подсказки клиент видит четыре пустых поля и решает, что
                  текст пропал. Предлагаем разложить его в один клик. */}
              {health.filled === 0 && editor.sections.extra.trim().length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-2.5">
                  <p className="max-w-[380px] text-[11px] leading-[1.5] text-agentos-muted">
                    {t.knowledge.splitHint}
                  </p>
                  <button
                    type="button"
                    onClick={() => applySplit(editor.sections.extra)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    {t.knowledge.splitAction}
                  </button>
                </div>
              )}

              <details className="mt-4 rounded-[8px] border border-agentos-line bg-agentos-bg">
                <summary className="cursor-pointer px-3.5 py-2.5 text-[12px] font-medium text-agentos-graphite">
                  {t.knowledge.extraLabel}
                  {editor.sections.extra.trim().length > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] tabular-nums text-agentos-subtle">
                      {t.knowledge.chars(editor.sections.extra.trim().length)}
                    </span>
                  )}
                </summary>
                <div className="px-3.5 pb-3">
                  <textarea
                    id="knowledge-extra"
                    aria-label={t.knowledge.extraLabel}
                    value={editor.sections.extra}
                    rows={3}
                    onChange={(event) => writeExtra(event.target.value)}
                    onKeyDown={handleKeyDown}
                    aria-describedby="knowledge-extra-hint"
                    placeholder={t.knowledge.extraPlaceholder}
                    className="min-h-[84px] w-full resize-y rounded-[8px] border border-agentos-line bg-agentos-card px-3.5 py-2.5 text-[14px] leading-[1.7] text-agentos-ink outline-none transition-colors duration-200 placeholder:text-agentos-subtle focus:border-agentos-graphite focus-visible:ring-2 focus-visible:ring-agentos-ink/10"
                  />
                  <p id="knowledge-extra-hint" className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
                    {t.knowledge.extraHint}
                  </p>
                </div>
              </details>
            </div>
          ) : (
            <div>
              <label
                htmlFor="knowledge-base"
                className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle"
              >
                {t.knowledge.textLabel}
              </label>
              <textarea
                id="knowledge-base"
                ref={textareaRef}
                value={editor.text}
                maxLength={MAX_KNOWLEDGE}
                onChange={(event) => writeText(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={14}
                aria-describedby="knowledge-hint"
                placeholder={t.knowledge.placeholder}
                className="min-h-[320px] w-full resize-y rounded-[8px] border border-agentos-line bg-agentos-bg px-4 py-3.5 text-[14px] leading-[1.75] text-agentos-ink outline-none transition-colors duration-200 placeholder:text-agentos-subtle focus:border-agentos-graphite focus:bg-agentos-card focus-visible:ring-2 focus-visible:ring-agentos-ink/10"
              />

              {canSplit && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-2.5">
                  <p className="max-w-[380px] text-[11px] leading-[1.5] text-agentos-muted">
                    {t.knowledge.splitHint}
                  </p>
                  <button
                    type="button"
                    onClick={splitText}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    {t.knowledge.splitAction}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <p id="knowledge-hint" className="text-[11px] leading-[1.5] text-agentos-subtle">
              {t.knowledge.hint}
            </p>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-agentos-subtle">
              {t.knowledge.chars(charCount)}
            </span>
          </div>

          {fileNotice && (
            <p
              role="status"
              className={cn(
                'mt-3 flex items-start gap-1.5 text-[11px] leading-[1.5]',
                fileNotice.tone === 'ok' ? 'text-agentos-muted' : 'text-agentos-down',
              )}
            >
              {fileNotice.tone === 'ok' ? (
                <Check size={12} strokeWidth={2} className="mt-[2px] shrink-0" aria-hidden="true" />
              ) : (
                <CircleAlert size={12} strokeWidth={1.9} className="mt-[2px] shrink-0" aria-hidden="true" />
              )}
              {fileNotice.text}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line px-5 py-3.5 sm:px-6">
          <p className="text-[11px] leading-[1.5] text-agentos-subtle">
            {savedAt ? t.knowledge.savedAt(savedAt) : t.knowledge.notSavedYet}
          </p>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
            <span className="hidden text-[11px] text-agentos-subtle sm:inline">Ctrl / ⌘ + Enter</span>
            <input
              ref={fileInputRef}
              type="file"
              // PDF не разбирается без pdf.js, поэтому и не предлагаем его выбрать:
              // кнопка с accept=.pdf гарантированно вела к ошибке.
              accept=".txt,text/plain"
              onChange={handleFileChange}
              className="sr-only"
              aria-hidden="true"
              tabIndex={-1}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-4 text-[13px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card sm:w-auto"
            >
              <Paperclip size={14} strokeWidth={1.8} aria-hidden="true" />
              {t.knowledge.upload}
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || !dirty}
              aria-busy={saving}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-all duration-200 hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle disabled:active:scale-100 sm:w-auto"
            >
              {saving && <ThinkingOrb state="working" size={20} label="Загрузка" />}
              {saving ? t.knowledge.saving : dirty ? t.knowledge.save : t.knowledge.savedButton}
            </button>
          </div>
        </div>
      </Card>

      <KnowledgeReadinessCard health={health} onFocusSection={focusSection} />

      {/* Живые регионы существуют постоянно: если узел создавать вместе с тостом,
          скринридер может не успеть прочитать появившийся текст. Ошибка идёт в
          assertive-регион, успех — в polite. */}
      <p role="status" aria-live="polite" className="sr-only">
        {toast?.tone === 'ok' ? toast.text : ''}
      </p>
      <p role="alert" aria-live="assertive" className="sr-only">
        {toast?.tone === 'error' ? toast.text : ''}
      </p>

      {toast && (
        <div
          className={cn(
            'fixed bottom-4 left-4 right-4 z-50 flex items-center gap-2 rounded-[8px] border px-4 py-3 text-[13px] font-medium shadow-[0_8px_24px_rgba(0,0,0,0.08)] sm:bottom-6 sm:left-auto sm:right-6 sm:min-w-[260px]',
            toast.tone === 'ok'
              ? 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText'
              : 'border-agentos-down/30 bg-agentos-down/10 text-agentos-down',
          )}
        >
          {toast.tone === 'ok' ? (
            <CheckCircle2 size={16} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
          ) : (
            <XCircle size={16} strokeWidth={1.9} className="shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label={t.knowledge.closeToast}
            className="-mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/30"
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
