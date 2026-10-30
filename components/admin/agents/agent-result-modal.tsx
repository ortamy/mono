'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Sparkles, X } from 'lucide-react';

import type { AgentRun } from '@/lib/agents/types';
import { localeTag, type Language } from '@/lib/i18n';
import { markdownToHtml } from '@/lib/markdown';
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

  return (
    <Dialog.Root
      open={Boolean(run)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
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

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="overflow-hidden rounded-[8px] border border-agentos-line bg-agentos-bg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line bg-agentos-soft/60 px-3 py-2">
                <span className="inline-flex items-center gap-2 font-mono text-[10.5px] text-agentos-subtle">
                  <span className="flex gap-1" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-agentos-line" />
                    <span className="h-2 w-2 rounded-full bg-agentos-line" />
                    <span className="h-2 w-2 rounded-full bg-agentos-down/50" />
                  </span>
                  agent.output
                </span>
                {run?.valueGenerated && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-agentos-up/30 bg-agentos-up/5 px-2 py-0.5 text-[10.5px] text-agentos-upText">
                    <Sparkles size={11} aria-hidden="true" />
                    {t.agents.resultValue}
                  </span>
                )}
              </div>
              <div className="max-h-[52vh] overflow-y-auto px-4 py-4">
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

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line px-5 py-3">
            <span className="text-[11px] text-agentos-faint">
              {run ? formatDate(run.createdAt, lang) : ''}
            </span>
            <Dialog.Close asChild>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {t.common.close}
              </button>
            </Dialog.Close>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
