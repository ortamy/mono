'use client';

import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { CLIENT, LEADS, STATS, type LeadSource, type LeadStatus } from '@/lib/dashboard-mock';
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
    pill: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText',
    dot: 'bg-agentos-up',
  },
};

const SOURCE_LABEL: Record<LeadSource, string> = {
  widget: 'widget',
  audit: 'audit',
  web: 'web',
};

const STATUS_FILTERS: { id: LeadStatus | 'all'; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'new', label: 'Новые' },
  { id: 'processed', label: 'Обработанные' },
  { id: 'booked', label: 'Записанные' },
];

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

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Экспорт заявок в CSV. BOM нужен Excel: без него кириллица открывается
 * кракозябрами. Экспортируем то, что видно на экране (с учётом фильтров), —
 * иначе файл расходился бы с таблицей.
 */
function exportCsv(leads: typeof LEADS) {
  const rows = [
    ['Имя', 'Телефон', 'Источник', 'Дата', 'Статус'],
    ...leads.map((lead) => [
      lead.name,
      lead.phone,
      SOURCE_LABEL[lead.source],
      lead.dateLabel,
      STATUS[lead.status].label,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `leads-${CLIENT.domain.replace(/\./g, '-')}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function LeadsTable() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<LeadStatus | 'all'>('all');

  const normalizedQuery = query.trim().toLowerCase();
  const queryDigits = query.replace(/\D/g, '');

  const visibleLeads = useMemo(
    () =>
      LEADS.filter((lead) => {
        if (status !== 'all' && lead.status !== status) return false;
        if (!normalizedQuery) return true;

        return (
          lead.name.toLowerCase().includes(normalizedQuery) ||
          lead.phone.toLowerCase().includes(normalizedQuery) ||
          (queryDigits.length >= 2 && lead.phone.replace(/\D/g, '').includes(queryDigits))
        );
      }),
    [normalizedQuery, queryDigits, status],
  );

  const filled = query.trim().length > 0 || status !== 'all';

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Заявки</h2>
          <p className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">
            Последние заявки из виджета на {CLIENT.domain}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportCsv(visibleLeads)}
          disabled={visibleLeads.length === 0}
          className="ml-auto inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-agentos-card"
        >
          <Download size={14} strokeWidth={1.8} aria-hidden="true" />
          Экспорт в CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-agentos-line px-5 py-2.5 sm:px-6">
        <div className="relative min-w-[180px] flex-1 sm:max-w-[260px]">
          <label htmlFor="lead-search" className="sr-only">
            Поиск по имени или телефону
          </label>
          <Search
            size={14}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-subtle"
            aria-hidden="true"
          />
          <input
            id="lead-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Имя или телефон"
            className="h-9 w-full rounded-control border border-agentos-line bg-agentos-card pl-8 pr-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          />
        </div>

        {/* Фильтр — группа переключателей, а не select: состояний четыре,
            и все они видны сразу, без лишнего клика в выпадашку. */}
        <div role="group" aria-label="Фильтр по статусу" className="flex flex-wrap gap-1">
          {STATUS_FILTERS.map((filter) => {
            const isActive = filter.id === status;

            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setStatus(filter.id)}
                aria-pressed={isActive}
                className={cn(
                  'inline-flex h-8 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors duration-200',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  isActive
                    ? 'border-agentos-ink bg-agentos-ink text-white'
                    : 'border-agentos-line bg-agentos-card text-agentos-graphite hover:bg-agentos-soft',
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* До появления таблицы (xl) на планшете и телефоне показываем карточки,
          чтобы пять колонок не сжимались в нечитаемое. */}
      <div className="hidden xl:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Заявки из виджета: имя, телефон, источник, дата и статус</caption>
          <thead>
            <tr className="border-b border-agentos-line bg-agentos-bg/60 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
              <th scope="col" className="px-5 py-2 font-medium sm:px-6">
                Имя
              </th>
              <th scope="col" className="w-[160px] px-3 py-2 font-medium">
                Телефон
              </th>
              <th scope="col" className="w-[92px] px-3 py-2 font-medium">
                Источник
              </th>
              <th scope="col" className="w-[104px] px-3 py-2 font-medium">
                Дата
              </th>
              <th scope="col" className="w-[116px] px-5 py-2 text-right font-medium sm:px-6">
                Статус
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-agentos-line">
            {visibleLeads.map((lead) => {
              const [date, time] = splitDate(lead.dateLabel);

              return (
                <tr key={lead.id} className="align-middle transition-colors duration-150 hover:bg-agentos-bg/70">
                  <td className="px-5 py-3 text-[13px] font-medium text-agentos-ink sm:px-6">{lead.name}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[11.5px] tabular-nums text-agentos-graphite">
                    {lead.phone}
                  </td>
                  <td className="px-3 py-3">
                    <span className="inline-flex rounded-[4px] bg-agentos-soft px-1.5 py-0.5 font-mono text-[10.5px] text-agentos-graphite">
                      {SOURCE_LABEL[lead.source]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="block text-[12px] text-agentos-graphite">{date}</span>
                    <span className="block font-mono text-[10.5px] tabular-nums text-agentos-subtle">{time}</span>
                  </td>
                  <td className="px-5 py-3 text-right sm:px-6">
                    <StatusBadge status={lead.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {visibleLeads.length === 0 && (
          <p className="px-5 py-10 text-center text-[12px] leading-[1.5] text-agentos-muted sm:px-6">
            Ничего не нашлось. Измените запрос или сбросьте фильтр по статусу.
          </p>
        )}
      </div>

      <ul className="divide-y divide-agentos-line xl:hidden">
        {visibleLeads.map((lead) => {
          const [date, time] = splitDate(lead.dateLabel);

          return (
            <li key={lead.id} className="px-5 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-agentos-ink">{lead.name}</p>
                  <p className="mt-1 font-mono text-[11.5px] tabular-nums text-agentos-graphite">{lead.phone}</p>
                </div>
                <StatusBadge status={lead.status} />
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px] tabular-nums text-agentos-subtle">
                <span className="rounded-[3px] bg-agentos-soft px-1 py-0.5 text-agentos-graphite">
                  {SOURCE_LABEL[lead.source]}
                </span>
                <span>
                  {date}
                  {time ? `, ${time}` : ''}
                </span>
              </p>
            </li>
          );
        })}

        {visibleLeads.length === 0 && (
          <li className="px-5 py-10 text-center text-[12px] leading-[1.5] text-agentos-muted">
            Ничего не нашлось. Измените запрос или сбросьте фильтр по статусу.
          </li>
        )}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-2.5 sm:px-6">
        <p className="text-[11px] leading-[1.5] text-agentos-subtle" aria-live="polite">
          {filled
            ? `Найдено: ${visibleLeads.length} из ${LEADS.length}`
            : `Показаны ${LEADS.length} последних из ${STATS.leads} заявок за месяц.`}
        </p>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
          Обновлено только что
        </span>
      </div>
    </Card>
  );
}
