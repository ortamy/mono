'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BookOpen, X } from 'lucide-react';
import type { GuideToken } from '@/lib/dashboard-i18n';
import { CopyButton } from './copy-button';
import { useDashboardI18n } from './i18n';

/**
 * Модалка «Инструкция для WordPress / Tilda / Shopify».
 *
 * Клиент кабинета — владелец компании или отеля, а не разработчик: ему нужен
 * готовый путь «куда нажать», а не абзац про `</body>`. Поэтому у каждой CMS
 * свой короткий сценарий, а сниппет продублирован прямо в модалке — чтобы не
 * закрывать её и не искать код на странице.
 *
 * Тексты инструкций живут в словаре кабинета (lib/dashboard-i18n.ts) в виде
 * токенов: обычный текст, инлайн-код и выделение. Так английская версия —
 * не подстрочник поверх русской разметки, а отдельный текст с той же
 * структурой.
 *
 * Доступность обеспечивает Radix Dialog: фокус-трап, закрытие по Escape и
 * клику по оверлею, возврат фокуса на кнопку-триггер, `role="dialog"` и
 * `aria-modal`.
 */

interface InstallGuideDialogProps {
  snippet: string;
}

/** Инлайн-код в тексте шага: тег или путь к файлу. */
function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-[3px] bg-agentos-soft px-1 py-0.5 font-mono text-[11px] text-agentos-graphite">
      {children}
    </code>
  );
}

/** Рендер токенов шага: текст, <code> и <strong> в исходном порядке. */
function Tokens({ tokens }: { tokens: GuideToken[] }) {
  return (
    <>
      {tokens.map((token, index) => {
        if (token.kind === 'code') return <Code key={index}>{token.value}</Code>;
        if (token.kind === 'strong') {
          return (
            <strong key={index} className="font-medium text-agentos-ink">
              {token.value}
            </strong>
          );
        }
        return <span key={index}>{token.value}</span>;
      })}
    </>
  );
}

export function InstallGuideDialog({ snippet }: InstallGuideDialogProps) {
  const { t } = useDashboardI18n();

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <BookOpen size={14} strokeWidth={1.8} aria-hidden="true" />
          {t.installGuide.trigger}
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[600px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {t.installGuide.title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
                {t.installGuide.description}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.installGuide.closeAria}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* Та же инверсная пара, что и в overview-panel: text-agentos-bg/90 не
              компилируется (opacity на var()) и текст скрипта сливался с плашкой. */}
          <div className="mt-4 rounded-[8px] bg-agentos-inverse px-4 py-3">
            <p className="font-mono text-[11.5px] leading-[1.65] break-all text-agentos-inverseInk">{snippet}</p>
            <CopyButton
              value={snippet}
              label={t.installGuide.copySnippet}
              variant="outline"
              className="mt-2.5"
            />
          </div>

          <div className="mt-5 space-y-5">
            {t.installGuide.guides.map((guide) => (
              <section key={guide.name}>
                <h3 className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                  {guide.name}
                </h3>
                <ol className="mt-2 space-y-1.5">
                  {guide.steps.map((step, index) => (
                    <li key={index} className="flex items-start gap-2.5">
                      <span
                        className="mt-[2px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-[10px] font-medium tabular-nums text-agentos-graphite"
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                      <span className="text-[13px] leading-[1.55] text-agentos-graphite">
                        <Tokens tokens={step} />
                      </span>
                    </li>
                  ))}
                </ol>
                {guide.note && (
                  <p className="mt-2 pl-[28px] text-[12px] leading-[1.5] text-agentos-muted">
                    <Tokens tokens={guide.note} />
                  </p>
                )}
              </section>
            ))}
          </div>

          <p className="mt-5 border-t border-agentos-line pt-4 text-[12px] leading-[1.55] text-agentos-muted">
            {t.installGuide.otherCmsBefore} <Code>{'</body>'}</Code>
            {t.installGuide.otherCmsAfter}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
