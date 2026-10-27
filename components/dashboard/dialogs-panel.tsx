'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CalendarCheck, Download, Search } from 'lucide-react';
import {
  CLIENT,
  DIALOGS_LIST,
  MESSAGES,
  STATS,
  resolveDialogStatus,
  type ConversationStatus,
  type DashboardTabId,
  type DialogSummary,
} from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card } from './ui';
import { useDashboardI18n } from './i18n';
import type { DashboardMessages } from '@/lib/dashboard-i18n';

interface DialogsPanelProps {
  onNavigate: (tab: DashboardTabId) => void;
}

/**
 * Статус — это вывод из переписки, а не ручная метка в списке: `booked`
 * выставляется только при отправленной форме `booking_form` (см.
 * resolveDialogStatus в dashboard-mock). Цвета семантические и только в бейдже,
 * чтобы не конкурировать с монохромным акцентом кабинета.
 *
 * Подпись статуса приходит из словаря: цвет и форма не зависят от языка.
 */
const STATUS_STYLES: Record<ConversationStatus, { badge: string; dot: string }> = {
  booked: {
    badge: 'border-agentos-up/25 bg-agentos-up/10 text-agentos-upText',
    dot: 'bg-agentos-up',
  },
  question: {
    badge: 'border-agentos-line bg-agentos-soft text-agentos-graphite',
    dot: 'bg-agentos-faint',
  },
  lost: {
    badge: 'border-agentos-down/25 bg-agentos-down/10 text-agentos-down',
    dot: 'bg-agentos-down',
  },
};

function statusLabel(status: ConversationStatus, t: DashboardMessages): string {
  if (status === 'booked') return t.dialogs.statusBooked;
  if (status === 'question') return t.dialogs.statusQuestion;
  return t.dialogs.statusLost;
}

function StatusBadge({ status }: { status: ConversationStatus }) {
  const { t } = useDashboardI18n();
  const meta = STATUS_STYLES[status];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium',
        meta.badge,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} aria-hidden="true" />
      {statusLabel(status, t)}
    </span>
  );
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** Экспорт выбранной переписки в CSV с BOM — иначе Excel не увидит кириллицу. */
function exportCsv(dialog: DialogSummary, t: DashboardMessages) {
  const rows = [
    [t.dialogs.csvDate, t.dialogs.csvRole, t.dialogs.csvMessage],
    ...MESSAGES.filter((message) => message.dialogId === dialog.id).map((message) => [
      message.dateLabel,
      message.type === 'booking_form'
        ? t.dialogs.bookingForm
        : message.role === 'agent'
          ? t.dialogs.roleAgent
          : t.dialogs.roleClient,
      message.type === 'booking_form' ? t.dialogs.bookingForm : message.text,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `dialog-${dialog.id}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function DialogsPanel({ onNavigate }: DialogsPanelProps) {
  const { t } = useDashboardI18n();
  const [selectedId, setSelectedId] = useState<string>(DIALOGS_LIST[0].id);
  const [query, setQuery] = useState('');
  const threadRef = useRef<HTMLOListElement>(null);

  // Три сводные цифры над списком: общий объём, записи и «пустые» вопросы.
  const summary = [
    { label: t.dialogs.summaryDialogs, value: STATS.dialogs, hint: t.dialogs.summaryDialogsHint },
    { label: t.dialogs.summaryBooked, value: STATS.leads, hint: t.dialogs.summaryBookedHint },
    {
      label: t.dialogs.summaryQuestions,
      value: STATS.dialogs - STATS.leads,
      hint: t.dialogs.summaryQuestionsHint,
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const queryDigits = query.replace(/\D/g, '');
  const visibleDialogs = DIALOGS_LIST.filter((dialog) => {
    if (!normalizedQuery) return true;

    const phoneDigits = dialog.phone.replace(/\D/g, '');

    return (
      dialog.patientName.toLowerCase().includes(normalizedQuery) ||
      dialog.phone.toLowerCase().includes(normalizedQuery) ||
      // Цифры: «595» должно находить «+995 595 …», даже если формат не совпал.
      (queryDigits.length >= 2 && phoneDigits.includes(queryDigits))
    );
  });

  // Если поиск скрыл выбранного пациента — показываем первый найденный,
  // иначе справа остался бы чат, которого нет в списке.
  const activeDialog = visibleDialogs.find((dialog) => dialog.id === selectedId) ?? visibleDialogs[0] ?? null;
  const activeMessages = activeDialog
    ? MESSAGES.filter((message) => message.dialogId === activeDialog.id)
    : [];

  // Чат открывается на последнем сообщении: в инбоксе важно именно оно, а не
  // первая реплика. Зависимость — id диалога, чтобы не дёргать прокрутку на
  // каждый ререндер при вводе в поиске.
  useEffect(() => {
    const list = threadRef.current;
    if (!list) return;

    const toBottom = () => {
      list.scrollTop = list.scrollHeight;
    };

    toBottom();

    // Панель «Диалоги» смонтирована всегда, но до первого открытия вкладки она
    // скрыта — высота нулевая, и scrollTop выставить некуда. Ждём, пока размер
    // появится, и прокручиваем один раз.
    if (list.clientHeight === 0) {
      const observer = new ResizeObserver(() => {
        if (list.clientHeight > 0) {
          toBottom();
          observer.disconnect();
        }
      });
      observer.observe(list);
      return () => observer.disconnect();
    }
  }, [activeDialog?.id]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {summary.map((item) => (
          <Card key={item.label} className="px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">{item.label}</p>
            <p className="mt-1.5 text-[22px] font-semibold leading-none tracking-[-0.6px] tabular-nums text-agentos-ink">
              {item.value}
            </p>
            <p className="mt-1 text-[11px] leading-[1.4] text-agentos-muted">{item.hint}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        {/* Высота привязана к окну: на ноутбуке инбокс не уезжает под фолд,
            а на большом экране не растягивается в пустую белую полосу. */}
        <div className="grid lg:h-[clamp(420px,calc(100dvh_-_26rem),620px)] lg:grid-cols-3">
          {/* Список пациентов: треть ширины. */}
          <div className="flex min-h-0 flex-col border-b border-agentos-line lg:border-b-0 lg:border-r">
            <div className="border-b border-agentos-line px-4 py-3">
              <label htmlFor="dialog-search" className="sr-only">
                {t.dialogs.searchLabel}
              </label>
              <div className="relative">
                <Search
                  size={14}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-subtle"
                  aria-hidden="true"
                />
                <input
                  id="dialog-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t.dialogs.searchPlaceholder}
                  className="h-9 w-full rounded-control border border-agentos-line bg-agentos-card pl-8 pr-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                />
              </div>
            </div>

            <ul className="max-h-[300px] flex-1 overflow-y-auto lg:max-h-none" aria-label={t.dialogs.listAria}>
              {visibleDialogs.map((dialog) => {
                const isActive = activeDialog?.id === dialog.id;

                return (
                  <li key={dialog.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(dialog.id)}
                      aria-current={isActive ? 'true' : undefined}
                      className={cn(
                        'w-full border-b border-agentos-line px-4 py-3 text-left transition-colors duration-200',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-agentos-ink/30',
                        isActive ? 'bg-agentos-soft' : 'hover:bg-agentos-soft/60',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium text-agentos-ink">
                          {dialog.patientName}
                        </span>
                        <span className="shrink-0 text-[10px] tabular-nums text-agentos-subtle">{dialog.date}</span>
                      </span>
                      <span className="mt-1 block truncate text-[12px] leading-[1.45] text-agentos-graphite">
                        {dialog.lastMessage}
                      </span>
                      <span className="mt-1.5 flex">
                        <StatusBadge status={resolveDialogStatus(dialog)} />
                      </span>
                    </button>
                  </li>
                );
              })}

              {visibleDialogs.length === 0 && (
                <li className="px-4 py-8 text-center text-[12px] leading-[1.5] text-agentos-muted">
                  {t.dialogs.emptySearch}
                </li>
              )}
            </ul>

            <p className="border-t border-agentos-line px-4 py-2.5 text-[11px] text-agentos-subtle" aria-live="polite">
              {query
                ? t.dialogs.foundOf(visibleDialogs.length, DIALOGS_LIST.length)
                : t.dialogs.shownOf(DIALOGS_LIST.length, STATS.dialogs)}
            </p>
          </div>

          {/* Переписка выбранного пациента: две трети ширины. */}
          <div className="flex min-h-0 min-w-0 flex-col lg:col-span-2">
            {activeDialog ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                        {activeDialog.patientName}
                      </h2>
                      <StatusBadge status={resolveDialogStatus(activeDialog)} />
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-agentos-muted">
                      {activeDialog.phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportCsv(activeDialog, t)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    <Download size={13} strokeWidth={1.8} aria-hidden="true" />
                    {t.dialogs.exportLabel}
                  </button>
                </div>

                <ol
                  ref={threadRef}
                  className="max-h-[420px] flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6 lg:max-h-none"
                >
                  {activeMessages.map((message) => {
                    if (message.type === 'booking_form') {
                      return (
                        <li key={message.id} className="flex justify-center">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-up/25 bg-agentos-up/10 px-3 py-1.5 text-[11px] font-medium text-agentos-upText">
                            <CalendarCheck size={13} strokeWidth={1.8} aria-hidden="true" />
                            {/* Системная плашка, а не реплика пациента: текст берём из
                                словаря, иначе в английской версии она осталась бы русской. */}
                            {t.dialogs.bookingForm}
                            <span className="font-mono text-[10px] opacity-70">{message.dateLabel}</span>
                          </span>
                        </li>
                      );
                    }

                    const isAgent = message.role === 'agent';

                    return (
                      <li key={message.id} className={cn('flex flex-col', isAgent ? 'items-start' : 'items-end')}>
                        <div
                          className={cn(
                            'mb-1.5 flex items-center gap-2 text-[11px] text-agentos-subtle',
                            !isAgent && 'flex-row-reverse',
                          )}
                        >
                          <span className="inline-flex items-center gap-1.5 font-medium text-agentos-graphite">
                            <span
                              className={cn('h-1.5 w-1.5 rounded-full', isAgent ? 'bg-agentos-ink' : 'bg-agentos-faint')}
                              aria-hidden="true"
                            />
                            {isAgent ? t.dialogs.roleAgent : t.dialogs.roleClient}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{message.dateLabel}</span>
                        </div>
                        <p
                          className={cn(
                            'max-w-[86%] border px-4 py-2.5 text-[13.5px] leading-[1.6] sm:max-w-[74%]',
                            isAgent
                              ? 'rounded-[12px] rounded-tl-[3px] border-agentos-line bg-agentos-soft text-agentos-graphite'
                              : 'rounded-[12px] rounded-tr-[3px] border-agentos-line bg-agentos-card text-agentos-ink shadow-[0_1px_2px_rgba(10,10,10,0.04)]',
                          )}
                        >
                          {message.text}
                        </p>
                      </li>
                    );
                  })}
                </ol>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-3 sm:px-6">
                  <p className="text-[11px] leading-[1.5] text-agentos-subtle">{t.dialogs.dialogFrom(CLIENT.domain)}</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('knowledge')}
                    className="inline-flex items-center gap-1 py-1.5 -my-1.5 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    {t.dialogs.configure}
                    <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <p className="text-[14px] font-medium text-agentos-ink">{t.dialogs.notSelected}</p>
                <p className="max-w-[280px] text-[12px] leading-[1.55] text-agentos-muted">
                  {t.dialogs.notSelectedHint}
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
