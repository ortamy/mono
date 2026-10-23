'use client';

import { ArrowUpRight, Download } from 'lucide-react';
import { CLIENT, DIALOGS, STATS, type DashboardTabId } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card } from './ui';

interface DialogsPanelProps {
  onNavigate: (tab: DashboardTabId) => void;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** Экспорт переписки в CSV с BOM — иначе Excel не увидит кириллицу. */
function exportCsv() {
  const rows = [
    ['Дата', 'Роль', 'Сообщение'],
    ...[...DIALOGS].reverse().map((dialog) => [
      dialog.dateLabel,
      dialog.role === 'agent' ? 'Агент' : 'Клиент',
      dialog.text,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `dialogs-${CLIENT.domain.replace(/\./g, '-')}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function DialogsPanel({ onNavigate }: DialogsPanelProps) {
  const messages = [...DIALOGS].reverse();

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Последние сообщения</h2>
          <p className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
            Пять последних сообщений из виджета на {CLIENT.domain}.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="ml-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <Download size={14} strokeWidth={1.8} aria-hidden="true" />
          Экспорт в CSV
        </button>
      </div>

      <ol className="space-y-5 px-5 py-6 sm:px-6">
        {messages.map((dialog) => {
          const isAgent = dialog.role === 'agent';

          return (
            <li key={dialog.id} className={cn('flex flex-col', isAgent ? 'items-start' : 'items-end')}>
              <div
                className={cn(
                  'mb-1.5 flex items-center gap-2 text-[11px] text-agentos-faint',
                  !isAgent && 'flex-row-reverse',
                )}
              >
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 font-medium',
                    isAgent ? 'text-agentos-graphite' : 'text-agentos-muted',
                  )}
                >
                  <span
                    className={cn('h-1.5 w-1.5 rounded-full', isAgent ? 'bg-agentos-ink' : 'bg-agentos-faint')}
                    aria-hidden="true"
                  />
                  {isAgent ? 'Агент' : 'Клиент'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{dialog.dateLabel}</span>
              </div>
              <p
                className={cn(
                  'max-w-[86%] border px-4 py-2.5 text-[13.5px] leading-[1.6] sm:max-w-[74%]',
                  isAgent
                    ? 'rounded-[12px] rounded-tl-[3px] border-agentos-line bg-agentos-soft text-agentos-graphite'
                    : 'rounded-[12px] rounded-tr-[3px] border-agentos-line bg-agentos-card text-agentos-ink shadow-[0_1px_2px_rgba(10,10,10,0.04)]',
                )}
              >
                {dialog.text}
              </p>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-[1.5] text-agentos-faint">
          Показаны последние 5 из {STATS.dialogs} сообщений за месяц.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('knowledge')}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          Настроить ответы
          <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </Card>
  );
}
