'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BookOpen, X } from 'lucide-react';
import { CopyButton } from './copy-button';

/**
 * Модалка «Инструкция для WordPress / Tilda / Shopify».
 *
 * Клиент кабинета — владелец клиники или отеля, а не разработчик: ему нужен
 * готовый путь «куда нажать», а не абзац про `</body>`. Поэтому у каждой CMS
 * свой короткий сценарий, а сниппет продублирован прямо в модалке — чтобы не
 * закрывать её и не искать код на странице.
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

interface Guide {
  name: string;
  steps: ReactNode[];
  note?: ReactNode;
}

const GUIDES: Guide[] = [
  {
    name: 'WordPress',
    steps: [
      <>
        Установите плагин <strong className="font-medium text-agentos-ink">WPCode</strong> (подойдёт и
        «Insert Headers and Footers»).
      </>,
      <>
        Добавьте сниппет типа <Code>HTML</Code> и выберите размещение в футере —{' '}
        <Code>Footer</Code>.
      </>,
      <>Вставьте код, включите сниппет и сохраните. Правки темы не нужны.</>,
    ],
    note: (
      <>
        Без плагина: «Внешний вид» → «Редактор темы» → <Code>footer.php</Code>, вставить перед{' '}
        <Code>{'</body>'}</Code>.
      </>
    ),
  },
  {
    name: 'Tilda',
    steps: [
      <>
        Откройте «Настройки сайта» → «Ещё» → «HTML-код для вставки внутрь{' '}
        <Code>HEAD</Code>».
      </>,
      <>Вставьте код в поле и нажмите «Сохранить».</>,
      <>Опубликуйте сайт — виджет появится на всех страницах.</>,
    ],
    note: (
      <>
        Нужен виджет только на одной странице — используйте блок <Code>T123</Code> (HTML-код).
        Скрипт сам дождётся загрузки страницы, поэтому <Code>HEAD</Code> безопасен.
      </>
    ),
  },
  {
    name: 'Shopify',
    steps: [
      <>
        «Онлайн-магазин» → «Темы» → у активной темы «⋯» → «Редактировать код».
      </>,
      <>
        В папке <Code>Layout</Code> откройте <Code>theme.liquid</Code>.
      </>,
      <>
        Вставьте код перед <Code>{'</body>'}</Code> и нажмите «Сохранить».
      </>,
    ],
    note: <>Код заработает на всех страницах магазина, включая оформление заказа.</>,
  },
];

export function InstallGuideDialog({ snippet }: InstallGuideDialogProps) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <BookOpen size={14} strokeWidth={1.8} aria-hidden="true" />
          Инструкция для WordPress / Tilda / Shopify
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[600px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                Как вставить скрипт
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
                Выберите CMS — в каждом случае это 2–3 шага без правок вёрстки.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Закрыть инструкцию"
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* Та же инверсная пара, что и в overview-panel: text-agentos-bg/90 не
              компилируется (opacity на var()), и текст скрипта сливался с плашкой. */}
          <div className="mt-4 rounded-[8px] bg-agentos-inverse px-4 py-3">
            <p className="font-mono text-[11.5px] leading-[1.65] break-all text-agentos-inverseInk">{snippet}</p>
            <CopyButton
              value={snippet}
              label="Скопировать скрипт"
              variant="outline"
              className="mt-2.5"
            />
          </div>

          <div className="mt-5 space-y-5">
            {GUIDES.map((guide) => (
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
                      <span className="text-[13px] leading-[1.55] text-agentos-graphite">{step}</span>
                    </li>
                  ))}
                </ol>
                {guide.note && (
                  <p className="mt-2 pl-[28px] text-[12px] leading-[1.5] text-agentos-muted">{guide.note}</p>
                )}
              </section>
            ))}
          </div>

          <p className="mt-5 border-t border-agentos-line pt-4 text-[12px] leading-[1.55] text-agentos-muted">
            Другая CMS или самописный сайт — вставьте код в шаблон перед{' '}
            <Code>{'</body>'}</Code>. Скрипт дождётся загрузки страницы, ошибок в консоли не будет.
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
