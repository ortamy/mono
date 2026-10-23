'use client';

import { Download } from 'lucide-react';
import { CLIENT, LEADS, STATS, type LeadStatus } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card } from './ui';

const STATUS: Record<LeadStatus, { label: string; pill: string; dot: string }> = {
  new: {
    label: 'Новый',
    pill: 'border-agentos-line bg-agentos-soft text-agentos-ink',
    dot: 'bg-agentos-ink',
  },
  processed: {
    label: 'Обработан',
    pill: 'border-agentos-line bg-agentos-bg text-agentos-graphite',
    dot: 'bg-agentos-graphite',
  },
  booked: {
    label: 'Записан',
    pill: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-up',
    dot: 'bg-agentos-up',
  },
};

function StatusBadge({ status }: { status: LeadStatus }) {
  const style = STATUS[status];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
        style.pill,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} aria-hidden="true" />
      {style.label}
    </span>
  );
}

/** Дата и время хранятся одной строкой; в таблице разносим их по двум строкам. */
function splitDate(dateLabel: string): [string, string] {
  const [date, time] = dateLabel.split(', ');
  return [date, time ?? ''];
}

export function LeadsTable() {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Заявки</h2>
          <p className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
            Пять последних заявок из виджета на {CLIENT.domain}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.alert('Экспорт в CSV')}
          className="ml-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <Download size={14} strokeWidth={1.8} aria-hidden="true" />
          Экспорт в CSV
        </button>
      </div>

      {/* До появления таблицы (xl) на планшете и телефоне показываем карточки,
          чтобы пять колонок не сжимались в нечитаемое. */}
      <div className="hidden xl:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Последние пять заявок из виджета</caption>
          <thead>
            <tr className="border-b border-agentos-line bg-agentos-bg/60 text-[10px] uppercase tracking-[0.1em] text-agentos-faint">
              <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">
                Имя
              </th>
              <th scope="col" className="w-[160px] px-3 py-2.5 font-medium">
                Телефон
              </th>
              <th scope="col" className="w-[92px] px-3 py-2.5 font-medium">
                Источник
              </th>
              <th scope="col" className="w-[104px] px-3 py-2.5 font-medium">
                Дата
              </th>
              <th scope="col" className="w-[116px] px-5 py-2.5 text-right font-medium sm:px-6">
                Статус
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-agentos-line">
            {LEADS.map((lead) => {
              const [date, time] = splitDate(lead.dateLabel);

              return (
                <tr key={lead.id} className="align-middle transition-colors duration-150 hover:bg-agentos-bg/70">
                  <td className="px-5 py-3.5 text-[13px] font-medium text-agentos-ink sm:px-6">{lead.name}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 font-mono text-[11.5px] tabular-nums text-agentos-graphite">
                    {lead.phone}
                  </td>
                  <td className="px-3 py-3.5">
                    <span className="inline-flex rounded-[4px] bg-agentos-soft px-1.5 py-0.5 font-mono text-[10.5px] text-agentos-muted">
                      {lead.source}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    <span className="block text-[12px] text-agentos-graphite">{date}</span>
                    <span className="block font-mono text-[10.5px] tabular-nums text-agentos-faint">{time}</span>
                  </td>
                  <td className="px-5 py-3.5 text-right sm:px-6">
                    <StatusBadge status={lead.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-agentos-line xl:hidden">
        {LEADS.map((lead) => {
          const [date, time] = splitDate(lead.dateLabel);

          return (
            <li key={lead.id} className="px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-agentos-ink">{lead.name}</p>
                  <p className="mt-1 font-mono text-[11.5px] tabular-nums text-agentos-graphite">{lead.phone}</p>
                </div>
                <StatusBadge status={lead.status} />
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px] tabular-nums text-agentos-faint">
                <span className="rounded-[3px] bg-agentos-soft px-1 py-0.5 text-agentos-muted">{lead.source}</span>
                <span>
                  {date}
                  {time ? `, ${time}` : ''}
                </span>
              </p>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-[1.5] text-agentos-faint">
          Показаны последние 5 из {STATS.leads} заявок за месяц.
        </p>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-faint">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
          Обновлено только что
        </span>
      </div>
    </Card>
  );
}
