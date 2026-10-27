'use client';

import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { CLIENT, LEADS, STATS, type LeadSource, type LeadStatus } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card } from './ui';
import { useDashboardI18n } from './i18n';
import type { DashboardMessages } from '@/lib/dashboard-i18n';

/** Оформление статуса заявки. Подписи — в словаре кабинета. */
const STATUS_STYLES: Record<LeadStatus, { pill: string; dot: string }> = {
  new: {
    pill: 'border-agentos-line bg-agentos-soft text-agentos-ink',
    dot: 'bg-agentos-ink',
  },
  processed: {
    pill: 'border-agentos-line bg-agentos-bg text-agentos-graphite',
    dot: 'bg-agentos-graphite',
  },
  booked: {
    pill: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText',
    dot: 'bg-agentos-up',
  },
};

const SOURCE_LABEL: Record<LeadSource, string> = {
  widget: 'widget',
  audit: 'audit',
  web: 'web',
};

function statusLabel(status: LeadStatus, t: DashboardMessages): string {
  if (status === 'new') return t.leads.statusNew;
  if (status === 'processed') return t.leads.statusProcessed;
  return t.leads.statusBooked;
}

function StatusBadge({ status }: { status: LeadStatus }) {
  const { t } = useDashboardI18n();
  const style = STATUS_STYLES[status];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium',
        style.pill,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} aria-hidden="true" />
      {statusLabel(status, t)}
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
 * иначе файл расходился бы с таблицей. Шапка и статусы — на языке интерфейса,
 * потому что это часть выгрузки, а не данные.
 */
function exportCsv(leads: typeof LEADS, t: DashboardMessages) {
  const rows = [
    [t.leads.csvName, t.leads.thPhone, t.leads.thSource, t.leads.thDate, t.leads.thStatus],
    ...leads.map((lead) => [
      lead.name,
      lead.phone,
      SOURCE_LABEL[lead.source],
      lead.dateLabel,
      statusLabel(lead.status, t),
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
  const { t } = useDashboardI18n();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<LeadStatus | 'all'>('all');

  // Фильтр — группа переключателей, а не select: состояний четыре,
  // и все они видны сразу, без лишнего клика в выпадашку.
  const statusFilters: { id: LeadStatus | 'all'; label: string }[] = [
    { id: 'all', label: t.leads.filterAll },
    { id: 'new', label: t.leads.filterNew },
    { id: 'processed', label: t.leads.filterProcessed },
    { id: 'booked', label: t.leads.filterBooked },
  ];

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
          <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">{t.leads.title}</h2>
          <p className="mt-1 text-[13px] leading-[1.55] text-agentos-muted">{t.leads.subtitle(CLIENT.domain)}</p>
        </div>
        <button
          type="button"
          onClick={() => exportCsv(visibleLeads, t)}
          disabled={visibleLeads.length === 0}
          className="ml-auto inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-agentos-card"
        >
          <Download size={14} strokeWidth={1.8} aria-hidden="true" />
          {t.leads.export}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-agentos-line px-5 py-2.5 sm:px-6">
        <div className="relative min-w-[180px] flex-1 sm:max-w-[260px]">
          <label htmlFor="lead-search" className="sr-only">
            {t.leads.searchLabel}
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
            placeholder={t.leads.searchPlaceholder}
            className="h-9 w-full rounded-control border border-agentos-line bg-agentos-card pl-8 pr-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          />
        </div>

        <div role="group" aria-label={t.leads.filterAria} className="flex flex-wrap gap-1">
          {statusFilters.map((filter) => {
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
          <caption className="sr-only">{t.leads.tableCaption}</caption>
          <thead>
            <tr className="border-b border-agentos-line bg-agentos-bg/60 text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
              <th scope="col" className="px-5 py-2 font-medium sm:px-6">
                {t.leads.thName}
              </th>
              <th scope="col" className="w-[160px] px-3 py-2 font-medium">
                {t.leads.thPhone}
              </th>
              <th scope="col" className="w-[92px] px-3 py-2 font-medium">
                {t.leads.thSource}
              </th>
              <th scope="col" className="w-[104px] px-3 py-2 font-medium">
                {t.leads.thDate}
              </th>
              <th scope="col" className="w-[116px] px-5 py-2 text-right font-medium sm:px-6">
                {t.leads.thStatus}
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
            {t.leads.empty}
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
          <li className="px-5 py-10 text-center text-[12px] leading-[1.5] text-agentos-muted">{t.leads.empty}</li>
        )}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-2.5 sm:px-6">
        <p className="text-[11px] leading-[1.5] text-agentos-subtle" aria-live="polite">
          {filled
            ? t.leads.foundOf(visibleLeads.length, LEADS.length)
            : t.leads.shownOf(LEADS.length, STATS.leads)}
        </p>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-subtle">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
          {t.leads.updatedNow}
        </span>
      </div>
    </Card>
  );
}
