'use client';

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Check, CheckCircle2, CircleAlert, Loader2, Paperclip, X, XCircle } from 'lucide-react';
import type { Account } from '@/lib/accounts/types';
import { saveAccount } from '@/lib/accounts/browser';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';

const TIPS = [
  'Цены и границы «от» по каждой услуге',
  'Часы работы, выходные и адрес',
  'Способы записи: телефон, WhatsApp, форма',
  'Правила переноса и отмены приёма',
];

const MAX_KNOWLEDGE = 200_000;

type FileNotice = { tone: 'ok' | 'error'; text: string };
type Toast = { tone: 'ok' | 'error'; text: string };

/** Русские формы слова «символ» для счётчика под полем. */
function charsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) return 'символ';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'символа';
  return 'символов';
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  return `${(bytes / 1024).toFixed(1).replace('.', ',')} КБ`;
}

interface KnowledgePanelProps {
  account: Account | null;
  /** Обновить снимок аккаунта после сохранения: шапка кабинета тоже показывает данные. */
  onSaved: () => void | Promise<unknown>;
}

export function KnowledgePanel({ account, onSaved }: KnowledgePanelProps) {
  const initial = account?.knowledge ?? '';
  const [content, setContent] = useState(initial);
  /** Снимок последнего успешно сохранённого текста, а не исходный текст. */
  const [savedContent, setSavedContent] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [fileNotice, setFileNotice] = useState<FileNotice | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Аккаунт приходит асинхронно: подхватываем базу знаний, когда он загрузился,
  // но не затираем то, что пользователь уже начал печатать.
  useEffect(() => {
    if (!account) return;
    if (dirty) return;
    // Синхронизация с асинхронным внешним источником: это не каскадный рендер,
    // а единственный момент, когда база знаний аккаунта стала доступна.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setContent(account.knowledge ?? '');
    setSavedContent(account.knowledge ?? '');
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

  /**
   * Сохранение базы знаний в аккаунт: lib/accounts/browser.ts сам выбирает
   * серверный роут или мок-режим. Время форматируется только после успеха,
   * иначе SSR и клиент разошлись бы в разметке.
   */
  async function save() {
    if (saving || !dirty) return;

    setSaving(true);
    setToast(null);

    try {
      await saveAccount({ knowledge: content });
      setDirty(false);
      setSavedContent(content);
      setSavedAt(new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));
      setFileNotice(null);
      setToast({ tone: 'ok', text: 'Сохранено' });
      await onSaved();
    } catch {
      setToast({ tone: 'error', text: 'Ошибка сохранения. Проверьте связь и попробуйте ещё раз.' });
    } finally {
      setSaving(false);
    }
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
   */
  async function loadFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setFileNotice({ tone: 'error', text: 'Файл больше 2 МБ — уменьшите его и попробуйте снова.' });
      return;
    }

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) {
      setFileNotice({
        tone: 'error',
        text: 'PDF пока не разбирается автоматически: сохраните текст как TXT или вставьте его вручную.',
      });
      return;
    }

    try {
      const text = await file.text();
      if (!text.trim()) {
        setFileNotice({ tone: 'error', text: 'Файл пустой — добавьте текст и попробуйте снова.' });
        return;
      }

      const trimmed = text.slice(0, MAX_KNOWLEDGE);
      setContent(trimmed);
      setDirty(trimmed !== savedContent);
      setFileNotice({
        tone: 'ok',
        text: `Загружен файл «${file.name}» (${formatSize(file.size)}). Проверьте текст и сохраните.`,
      });
      textareaRef.current?.focus();
    } catch {
      setFileNotice({ tone: 'error', text: 'Не удалось прочитать файл. Попробуйте TXT в кодировке UTF-8.' });
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Сбрасываем значение, иначе повторный выбор того же файла не вызовет change.
    event.target.value = '';
    if (file) void loadFile(file);
  }

  const charCount = content.trim().length;

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Прайс-лист и правила</h2>
            <p className="mt-1 max-w-[460px] text-[13px] leading-[1.55] text-agentos-muted">
              Агент отвечает клиентам только по этому тексту — без домыслов и придуманных цен.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
            <span
              className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-agentos-ink' : 'bg-agentos-up')}
              aria-hidden="true"
            />
            {dirty ? 'Есть несохранённые изменения' : 'Все изменения сохранены'}
          </span>
        </div>

        <div className="px-5 py-4 sm:px-6">
          <label
            htmlFor="knowledge-base"
            className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle"
          >
            Текст базы знаний
          </label>
          <textarea
            id="knowledge-base"
            ref={textareaRef}
            value={content}
            maxLength={MAX_KNOWLEDGE}
            onChange={(event) => {
              setContent(event.target.value);
              setDirty(event.target.value !== savedContent);
            }}
            onKeyDown={handleKeyDown}
            rows={12}
            aria-describedby="knowledge-hint"
            placeholder="Услуги, цены, режим работы, адрес и правила записи…"
            className="min-h-[300px] w-full resize-y rounded-[8px] border border-agentos-line bg-agentos-bg px-4 py-3.5 text-[14px] leading-[1.75] text-agentos-ink outline-none transition-colors duration-200 placeholder:text-agentos-subtle focus:border-agentos-graphite focus:bg-agentos-card focus-visible:ring-2 focus-visible:ring-agentos-ink/10"
          />

          <div className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <p id="knowledge-hint" className="text-[11px] leading-[1.5] text-agentos-subtle">
              Пишите короткими блоками: агент цитирует их почти дословно.
            </p>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-agentos-subtle">
              {charCount} {charsWord(charCount)}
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
            {savedAt ? `Сохранено в ${savedAt}` : 'Изменения сохраняются в аккаунт клиники'}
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
              Загрузить TXT
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || !dirty}
              aria-busy={saving}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-all duration-200 hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle disabled:active:scale-100 sm:w-auto"
            >
              {saving && <Loader2 size={14} strokeWidth={2} className="animate-spin" aria-hidden="true" />}
              {saving ? 'Сохраняем…' : dirty ? 'Сохранить изменения' : 'Все изменения сохранены'}
            </button>
          </div>
        </div>
      </Card>

      <Card className="h-fit lg:sticky lg:top-6">
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>Проверьте текст</Eyebrow>
          <h2 className="mt-2 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            Что агент берёт в ответ
          </h2>
        </div>
        <ul className="space-y-3 px-5 py-4 sm:px-6">
          {TIPS.map((tip) => (
            <li key={tip} className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite">
              <Check size={14} strokeWidth={2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
              {tip}
            </li>
          ))}
        </ul>
        <p className="border-t border-agentos-line px-5 py-3.5 text-[12px] leading-[1.6] text-agentos-muted sm:px-6">
          Если ответа нет в тексте, агент честно скажет об этом и предложит оставить телефон.
        </p>
      </Card>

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
            aria-label="Закрыть уведомление"
            className="-mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/30"
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
