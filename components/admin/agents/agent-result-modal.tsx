'use client';

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, Printer, Sparkles, ThumbsDown, ThumbsUp, X } from 'lucide-react';

import { submitAdminAgentFeedback } from '@/lib/admin/client';
import type { AgentFeedbackRating, AgentRun } from '@/lib/agents/types';
import { localeTag, type Language } from '@/lib/i18n';
import { markdownToHtml } from '@/lib/markdown';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';

/**
 * Модалка результата агента.
 *
 * Radix Dialog даёт фокус-трап, закрытие по Escape/клику по оверлею и возврат
 * фокуса на кнопку «Запустить». Отчёт приходит от модели в Markdown, поэтому
 * рендерим его тем же узким парсером, что и результаты задач (`lib/markdown.ts`,
 * он экранирует HTML) — без `dangerouslySetInnerHTML` из сырого ответа.
 *
 * `run === null` — окно закрыто. Открытие/закрытие управляется карточкой, чтобы
 * состояние отчёта не дублировалось.
 */

function formatDate(value: string, lang: Language): string {
  try {
    return new Date(value).toLocaleString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

export default function AgentResultModal({
  run,
  agentName,
  onClose,
}: {
  run: AgentRun | null;
  agentName: string;
  onClose: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const [isCopied, setIsCopied] = useState(false);
  const [copiedRunId, setCopiedRunId] = useState(run?.id ?? null);
  const copyTimer = useRef<number | null>(null);

  /** Обратная связь: оценка, причина отказа и статус отправки. */
  const [feedbackRating, setFeedbackRating] = useState<AgentFeedbackRating | null>(
    run?.feedbackRating ?? null,
  );
  const [feedbackRunId, setFeedbackRunId] = useState(run?.id ?? null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState(run?.feedbackText ?? '');
  const [feedbackStatus, setFeedbackStatus] = useState<'idle' | 'sending' | 'saved' | 'error'>(
    run?.feedbackRating ? 'saved' : 'idle',
  );
  const [feedbackError, setFeedbackError] = useState('');
  const [savedLesson, setSavedLesson] = useState(false);

  // Другой отчёт — другой текст: сбрасываем «Скопировано» во время рендера
  // (документированный React-паттерн), чтобы подпись не врала.
  if ((run?.id ?? null) !== copiedRunId) {
    setCopiedRunId(run?.id ?? null);
    setIsCopied(false);
  }

  // Оценка принадлежит конкретному прогону. При смене отчёта показываем его
  // сохранённую оценку, а не переносим состояние предыдущей модалки.
  if ((run?.id ?? null) !== feedbackRunId) {
    setFeedbackRunId(run?.id ?? null);
    setFeedbackRating(run?.feedbackRating ?? null);
    setFeedbackText(run?.feedbackText ?? '');
    setFeedbackOpen(false);
    setFeedbackStatus(run?.feedbackRating ? 'saved' : 'idle');
    setFeedbackError('');
    setSavedLesson(false);
  }

  // Таймер сброса живёт вне React: чистим его при размонтировании.
  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  async function handleCopy() {
    const text = run?.outputText;
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Нет разрешения или контекст небезопасный — оставляем кнопку в исходном
      // состоянии, чтобы не показывать ложное «Скопировано».
      return;
    }

    setIsCopied(true);
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setIsCopied(false), 2000);
  }

  const copyLabel = lang === 'en' ? 'Copy' : 'Копировать';
  const copiedLabel = lang === 'en' ? 'Copied' : 'Скопировано';

  /**
   * «Скачать PDF» — это печать браузера: «Сохранить как PDF» есть в диалоге
   * печати любого браузера, а серверный PDF потребовал бы отдельного роута,
   * шрифтов и верстки, которая разошлась бы с экранной. Печатные правила
   * (`app/globals.css`, `@media print`) прячут оболочку кабинета и оставляют
   * только `#printable-agent-report` чёрным по белому.
   */
  function handlePrint() {
    if (!run?.outputText) return;
    window.print();
  }

  /**
   * Отправить оценку. При -1 сервер сам запускает рефлексию и возвращает урок;
   * ошибка рефлексии не отменяет сохранённую оценку, поэтому `ok` и `lesson`
   * обрабатываются раздельно.
   */
  async function submitFeedback(rating: AgentFeedbackRating, text?: string) {
    const current = run;
    if (!current || feedbackStatus === 'sending') return;

    setFeedbackStatus('sending');
    setFeedbackError('');

    const result = await submitAdminAgentFeedback({
      runId: current.id,
      rating,
      text: text?.trim() || undefined,
    });

    if (!result.ok) {
      setFeedbackStatus('error');
      setFeedbackError(result.error || t.agents.feedback.error);
      return;
    }

    setFeedbackRating(rating);
    setFeedbackOpen(false);
    setFeedbackStatus('saved');
    setSavedLesson(Boolean(result.lesson));
  }

  function handleThumbDown() {
    if (feedbackStatus === 'sending') return;
    setFeedbackRating(-1);
    setFeedbackOpen(true);
    setFeedbackStatus('idle');
    setSavedLesson(false);
    setFeedbackError('');
  }

  return (
    <Dialog.Root
      open={Boolean(run)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="agent-result-overlay fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="agent-result-dialog fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                {t.agents.resultTitle}
              </p>
              <Dialog.Title className="mt-1 truncate text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {agentName}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[560px] text-[12px] leading-[1.55] text-agentos-muted">
                {t.agents.resultSubtitle}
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

          <div className="agent-result-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="agent-report-frame overflow-hidden rounded-[8px] border border-agentos-line bg-agentos-bg">
              <div className="agent-report-toolbar flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line bg-agentos-soft/60 px-3 py-2">
                <span className="inline-flex items-center gap-2 font-mono text-[10.5px] text-agentos-subtle">
                  <span className="flex gap-1" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-agentos-line" />
                    <span className="h-2 w-2 rounded-full bg-agentos-line" />
                    <span className="h-2 w-2 rounded-full bg-agentos-down/50" />
                  </span>
                  agent.output
                </span>
                <div className="flex items-center gap-2">
                  {run?.valueGenerated && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-agentos-up/30 bg-agentos-up/5 px-2 py-0.5 text-[10.5px] text-agentos-upText">
                      <Sparkles size={11} aria-hidden="true" />
                      {t.agents.resultValue}
                    </span>
                  )}
                  {run?.outputText ? (
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      aria-label={isCopied ? copiedLabel : copyLabel}
                      className={cn(
                        'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-control border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                        isCopied
                          ? 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText'
                          : 'border-agentos-line bg-agentos-card text-agentos-muted hover:border-agentos-ink/20 hover:bg-agentos-soft hover:text-agentos-ink',
                      )}
                    >
                      {isCopied ? (
                        <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <Copy size={12} strokeWidth={1.8} aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">{isCopied ? copiedLabel : copyLabel}</span>
                    </button>
                  ) : null}
                  <span role="status" aria-live="polite" className="sr-only">
                    {isCopied ? copiedLabel : ''}
                  </span>
                </div>
              </div>
              <div id="printable-agent-report" className="max-h-[52vh] overflow-y-auto px-4 py-4">
                {run?.outputText ? (
                  <div
                    className="text-[13.5px]"
                    dangerouslySetInnerHTML={{ __html: markdownToHtml(run.outputText) }}
                  />
                ) : (
                  <p className="text-[13px] text-agentos-muted">{t.agents.resultEmpty}</p>
                )}
              </div>
            </div>
          </div>

          <footer className="border-t border-agentos-line px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[11px] text-agentos-faint">
                  {run ? formatDate(run.createdAt, lang) : ''}
                </span>

                {/* Оценка отчёта: -1 открывает форму причины, +1 отправляется сразу. */}
                {run ? (
                  <div
                    role="group"
                    aria-label={t.agents.feedback.label}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => void submitFeedback(1)}
                      disabled={feedbackStatus === 'sending'}
                      aria-label={t.agents.feedback.helpful}
                      aria-pressed={feedbackRating === 1}
                      title={t.agents.feedback.helpful}
                      className={cn(
                        'inline-flex h-8 w-8 items-center justify-center rounded-control border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-50',
                        feedbackRating === 1
                          ? 'border-agentos-up bg-agentos-upSoft text-agentos-upText'
                          : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                      )}
                    >
                      <ThumbsUp size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleThumbDown}
                      disabled={feedbackStatus === 'sending'}
                      aria-label={t.agents.feedback.notHelpful}
                      aria-pressed={feedbackRating === -1}
                      title={t.agents.feedback.notHelpful}
                      className={cn(
                        'inline-flex h-8 w-8 items-center justify-center rounded-control border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-50',
                        feedbackRating === -1
                          ? 'border-agentos-down bg-agentos-downSoft text-agentos-down'
                          : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                      )}
                    >
                      <ThumbsDown size={14} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <span role="status" aria-live="polite" className="text-[11px] text-agentos-muted">
                      {feedbackStatus === 'sending'
                        ? t.agents.feedback.sending
                        : feedbackStatus === 'saved'
                          ? savedLesson
                            ? t.agents.feedback.savedLesson
                            : t.agents.feedback.saved
                          : ''}
                    </span>
                    {feedbackStatus === 'error' && !feedbackOpen ? (
                      <span role="alert" className="text-[11px] text-agentos-down">
                        {feedbackError || t.agents.feedback.error}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={!run?.outputText}
                  className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer size={14} strokeWidth={1.8} aria-hidden="true" />
                  {t.agents.downloadPdf}
                </button>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    {t.common.close}
                  </button>
                </Dialog.Close>
              </div>
            </div>

            {run && feedbackOpen && feedbackStatus !== 'saved' ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitFeedback(-1, feedbackText);
                }}
                className="mt-3 rounded-[8px] border border-agentos-line bg-agentos-bg p-3"
              >
                <label
                  htmlFor={`agent-feedback-${run.id}`}
                  className="block text-[11px] font-medium text-agentos-ink"
                >
                  {t.agents.feedback.prompt}
                </label>
                <textarea
                  id={`agent-feedback-${run.id}`}
                  value={feedbackText}
                  onChange={(event) => setFeedbackText(event.target.value)}
                  rows={2}
                  maxLength={2000}
                  disabled={feedbackStatus === 'sending'}
                  placeholder={t.agents.feedback.placeholder}
                  className="mt-1.5 w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-2.5 py-2 text-[12.5px] text-agentos-ink outline-none placeholder:text-agentos-subtle focus:border-agentos-ink/40 disabled:opacity-60"
                />
                {feedbackStatus === 'error' ? (
                  <p role="alert" className="mt-1.5 text-[11.5px] text-agentos-down">
                    {feedbackError}
                  </p>
                ) : null}
                <div className="mt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={feedbackStatus === 'sending'}
                    className="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[11.5px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                  >
                    {feedbackStatus === 'sending'
                      ? t.agents.feedback.sending
                      : t.agents.feedback.submit}
                  </button>
                </div>
              </form>
            ) : null}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
