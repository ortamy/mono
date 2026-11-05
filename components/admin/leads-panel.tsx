'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, Inbox, Loader2, RefreshCw } from 'lucide-react';

import { fetchAdminLeads, updateAdminLead } from '@/lib/admin/client';
import type { AdminLeadProductOption, AdminLeadRow } from '@/lib/admin/types';
import { LEAD_SEGMENTS, type LeadSegment } from '@/lib/leads/segments';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладка «Заявки»: реальные лиды из виджета (`leads`), а не находки парсера.
 *
 * Статус меняется прямо в строке, заметка раскрывается под строкой: это
 * ежедневная работа менеджера, и уводить его в отдельную модалку ради одного
 * селекта — лишний шаг. Ответ сервера подменяет строку локально, поэтому
 * таблица не мигает и не теряет место в списке.
 */

const LEAD_STATUS_IDS: AdminLeadRow['status'][] = ['new', 'contacted', 'booked', 'won', 'lost'];

const STATUS_PILL: Record<AdminLeadRow['status'], string> = {
  new: 'border-agentos-ink/25 bg-agentos-soft text-agentos-ink',
  contacted: 'border-agentos-line bg-agentos-bg text-agentos-graphite',
  booked: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText',
  won: 'border-agentos-up/40 bg-agentos-up/15 text-agentos-upText',
  lost: 'border-agentos-line bg-agentos-bg text-agentos-faint',
};

type FilterId = '' | AdminLeadRow['status'];
type SegmentFilterId = '' | LeadSegment;
type NotesState = 'idle' | 'saving' | 'saved';

/** Дата без времени из БД (`YYYY-MM-DD`) — полдень локального времени. */
function toTime(value: string): number | null {
  const text = value.length === 10 ? `${value}T12:00:00` : value;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
}

function dayLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

/** Человеческое имя продукта для колонки «Сегмент · Агент». */
function productLabelFor(row: AdminLeadRow, lang: Language): string {
  const name = lang === 'en' ? row.productNameEn : row.productNameRu;
  return (name || row.productSlug || row.agentInterest).trim();
}

export function LeadsPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [leads, setLeads] = useState<AdminLeadRow[] | null>(null);
  const [statusFilter, setStatusFilter] = useState<FilterId>('');
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilterId>('');
  const [productFilter, setProductFilter] = useState('');
  const [products, setProducts] = useState<AdminLeadProductOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [notesOpenId, setNotesOpenId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [notesState, setNotesState] = useState<NotesState>('idle');
  const loadedRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(
    async (
      filter: FilterId,
      segment: SegmentFilterId,
      productId: string,
      mode: 'initial' | 'refresh',
    ) => {
      requestRef.current += 1;
      const requestId = requestRef.current;

      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      setError('');

      const result = await fetchAdminLeads({
        ...(filter ? { status: filter } : {}),
        ...(segment ? { segment } : {}),
        ...(productId ? { productId } : {}),
      });

      // Фильтр могли переключить, пока запрос летел: старый ответ не применяем.
      if (requestRef.current !== requestId) return;

      if (result.ok) {
        setLeads(result.leads);
        setProducts(result.products);
        loadedRef.current = true;
      } else {
        setError(result.error);
      }

      setLoading(false);
      setRefreshing(false);
    },
    [],
  );

  useEffect(() => {
    if (!active) return;
    void load(
      statusFilter,
      segmentFilter,
      productFilter,
      loadedRef.current ? 'refresh' : 'initial',
    );
  }, [active, statusFilter, segmentFilter, productFilter, load]);

  function changeFilter(next: FilterId) {
    setStatusFilter(next);
    setNotesOpenId(null);
    setNotesState('idle');
    setRowError(null);
  }

  function changeSegmentFilter(next: SegmentFilterId) {
    setSegmentFilter(next);
    setNotesOpenId(null);
    setNotesState('idle');
    setRowError(null);
  }

  function changeProductFilter(next: string) {
    setProductFilter(next);
    setNotesOpenId(null);
    setNotesState('idle');
    setRowError(null);
  }

  function replaceLead(next: AdminLeadRow) {
    setLeads((prev) => (prev ? prev.map((item) => (item.id === next.id ? next : item)) : prev));
  }

  function toggleNotes(row: AdminLeadRow) {
    if (notesOpenId === row.id) {
      setNotesOpenId(null);
      setNotesState('idle');
      return;
    }
    setNotesOpenId(row.id);
    setNotesDraft(row.notes);
    setNotesState('idle');
    setRowError(null);
  }

  async function changeStatus(row: AdminLeadRow, next: AdminLeadRow['status']) {
    if (rowBusyId) return;
    setRowBusyId(row.id);
    setRowError(null);

    const result = await updateAdminLead({ id: row.id, status: next });

    if (!result.ok) {
      setRowError({ id: row.id, message: result.error });
      setRowBusyId(null);
      return;
    }

    replaceLead(result.lead);
    setRowBusyId(null);
  }

  async function saveNotes(row: AdminLeadRow) {
    if (notesState === 'saving') return;
    setNotesState('saving');
    setRowError(null);

    const result = await updateAdminLead({ id: row.id, notes: notesDraft.trim() });

    if (!result.ok) {
      setRowError({ id: row.id, message: result.error });
      setNotesState('idle');
      return;
    }

    replaceLead(result.lead);
    setNotesState('saved');
  }

  const rows = leads ?? [];
  const firstLoad = leads === null;

  return (
    <section aria-labelledby="admin-heading-leads-ops">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-leads-ops"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {t.ops.leads.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.ops.leads.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-muted">
            {t.ops.leads.countLabel(rows.length)}
          </span>

          <label htmlFor="admin-leads-status" className="sr-only">
            {t.ops.leads.filterAria}
          </label>
          <select
            id="admin-leads-status"
            value={statusFilter}
            onChange={(event) => changeFilter(event.target.value as FilterId)}
            className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-graphite focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
          >
            <option value="">{t.ops.leads.filterAll}</option>
            {LEAD_STATUS_IDS.map((status) => (
              <option key={status} value={status}>
                {t.ops.leads.statuses[status]}
              </option>
            ))}
          </select>

          {/* Сегментация (090): фильтр отдельный от статуса — «enterprise, новые». */}
          <label htmlFor="admin-leads-segment" className="sr-only">
            {t.ops.leads.filterSegmentAria}
          </label>
          <select
            id="admin-leads-segment"
            value={segmentFilter}
            onChange={(event) => changeSegmentFilter(event.target.value as SegmentFilterId)}
            className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-graphite focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
          >
            <option value="">{t.ops.leads.segmentAll}</option>
            {LEAD_SEGMENTS.map((segment) => (
              <option key={segment} value={segment}>
                {t.ops.leads.segments[segment]}
              </option>
            ))}
          </select>

          {/* Агент/продукт (090): «все лиды на ax-designer». */}
          <label htmlFor="admin-leads-product" className="sr-only">
            {t.ops.leads.filterProductAria}
          </label>
          <select
            id="admin-leads-product"
            value={productFilter}
            onChange={(event) => changeProductFilter(event.target.value)}
            className="h-8 max-w-[220px] rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-graphite focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
          >
            <option value="">{t.ops.leads.productAll}</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {lang === 'en' ? product.nameEn : product.nameRu}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              void load(
                statusFilter,
                segmentFilter,
                productFilter,
                leads === null ? 'initial' : 'refresh',
              )
            }
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            <RefreshCw
              size={12}
              strokeWidth={1.8}
              aria-hidden="true"
              className={refreshing ? 'animate-spin' : undefined}
            />
            {t.common.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={() =>
              void load(
                statusFilter,
                segmentFilter,
                productFilter,
                leads === null ? 'initial' : 'refresh',
              )
            }
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading && leads === null ? (
        <Card className="mt-4 overflow-hidden">
          <LeadsSkeleton />
        </Card>
      ) : firstLoad ? null : rows.length === 0 ? (
        <Card className="mt-4 overflow-hidden">
          <EmptyState title={t.ops.leads.empty} />
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[1120px] border-collapse text-left">
              <caption className="sr-only">{t.ops.leads.heading}</caption>
              <thead>
                <tr className="border-b border-agentos-line bg-agentos-bg/60">
                  <Th>{t.ops.leads.thDate}</Th>
                  <Th>{t.ops.leads.thClient}</Th>
                  <Th>{t.ops.leads.thName}</Th>
                  <Th>{t.ops.leads.thPhone}</Th>
                  <Th>{t.ops.leads.thService}</Th>
                  <Th>{t.ops.leads.thVisit}</Th>
                  <Th>{t.ops.leads.thSegmentAgent}</Th>
                  <Th>{t.ops.leads.thStatus}</Th>
                  <Th>{t.ops.leads.thSource}</Th>
                  <Th>{t.ops.leads.notesLabel}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const rowMessage = rowError && rowError.id === row.id ? rowError.message : '';

                  return (
                    <LeadRows
                      key={row.id}
                      row={row}
                      lang={lang}
                      busy={rowBusyId === row.id}
                      error={rowMessage}
                      notesOpen={notesOpenId === row.id}
                      notesDraft={notesDraft}
                      notesState={notesState}
                      onToggleNotes={() => toggleNotes(row)}
                      onNotesDraft={setNotesDraft}
                      onSaveNotes={() => void saveNotes(row)}
                      onStatus={(next) => void changeStatus(row, next)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-agentos-line sm:hidden">
            {rows.map((row) => {
              const rowMessage = rowError && rowError.id === row.id ? rowError.message : '';

              return (
                <li key={row.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
                          {row.name.trim() || row.accountEmail || '—'}
                        </p>
                        {row.isDemo && <DemoBadge />}
                      </div>
                      <p className="mt-0.5 text-[10.5px] tabular-nums text-agentos-subtle">
                        {dayLabel(row.createdAt, lang)}
                      </p>
                    </div>
                    <StatusSelect
                      row={row}
                      busy={rowBusyId === row.id}
                      onChange={(next) => void changeStatus(row, next)}
                    />
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.leads.thClient}
                      </dt>
                      <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">
                        {row.accountName.trim() || row.accountEmail || '—'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.leads.thPhone}
                      </dt>
                      <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">
                        <PhoneLink phone={row.phone} />
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.leads.thService}
                      </dt>
                      <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">
                        {row.service.trim() || t.ops.leads.noService}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.leads.thVisit}
                      </dt>
                      <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">
                        {row.visitDate.trim() || t.ops.leads.noVisit}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.leads.thSegmentAgent}
                      </dt>
                      <dd className="mt-0.5">
                        <SegmentBadge segment={row.segment} />
                        <p className="mt-1 truncate text-[10.5px] leading-[1.4] text-agentos-subtle">
                          {productLabelFor(row, lang) || t.ops.leads.noAgent}
                        </p>
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {t.ops.leads.thSource}
                      </dt>
                      <dd className="mt-0.5 truncate text-[12px] leading-[1.5] text-agentos-graphite">
                        {row.source.trim() || '—'}
                      </dd>
                    </div>
                  </dl>

                  {rowMessage && (
                    <p role="alert" className="mt-2 text-[11.5px] leading-[1.5] text-agentos-down">
                      {t.errors.map(rowMessage)}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleNotes(row)}
                      aria-expanded={notesOpenId === row.id}
                      className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-graphite transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      {t.ops.leads.notesLabel}
                    </button>
                  </div>

                  {notesOpenId === row.id && (
                    <NotesEditor
                      id={`lead-notes-card-${row.id}`}
                      value={notesDraft}
                      state={notesState}
                      goal={row.goal}
                      onChange={setNotesDraft}
                      onSubmit={() => void saveNotes(row)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}

function LeadRows({
  row,
  lang,
  busy,
  error,
  notesOpen,
  notesDraft,
  notesState,
  onToggleNotes,
  onNotesDraft,
  onSaveNotes,
  onStatus,
}: {
  row: AdminLeadRow;
  lang: Language;
  busy: boolean;
  error: string;
  notesOpen: boolean;
  notesDraft: string;
  notesState: NotesState;
  onToggleNotes: () => void;
  onNotesDraft: (value: string) => void;
  onSaveNotes: () => void;
  onStatus: (next: AdminLeadRow['status']) => void;
}) {
  const { t } = useAdminI18n();

  return (
    <>
      <tr className="border-b border-agentos-line/80 align-top last:border-0 hover:bg-agentos-soft/40">
        <td className="whitespace-nowrap px-4 py-3.5 text-[11.5px] tabular-nums text-agentos-graphite sm:px-5">
          {dayLabel(row.createdAt, lang)}
        </td>
        <td className="px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="break-all text-[12.5px] font-medium leading-[1.5] text-agentos-ink">
              {row.accountName.trim() || '—'}
            </p>
            {row.isDemo && <DemoBadge />}
          </div>
          <p className="mt-0.5 break-all text-[10.5px] text-agentos-subtle">{row.accountEmail}</p>
        </td>
        <td className="px-4 py-3.5 text-[12.5px] leading-[1.5] text-agentos-graphite sm:px-5">
          {row.name.trim() || '—'}
        </td>
        <td className="whitespace-nowrap px-4 py-3.5 text-[12px] leading-[1.5] sm:px-5">
          <PhoneLink phone={row.phone} />
        </td>
        <td className="px-4 py-3.5 text-[12px] leading-[1.5] text-agentos-graphite sm:px-5">
          {row.service.trim() || t.ops.leads.noService}
        </td>
        <td className="whitespace-nowrap px-4 py-3.5 text-[12px] leading-[1.5] text-agentos-graphite sm:px-5">
          {row.visitDate.trim() || t.ops.leads.noVisit}
        </td>
        <td className="px-4 py-3.5 sm:px-5">
          <SegmentBadge segment={row.segment} />
          <p
            className="mt-1 max-w-[170px] truncate text-[10.5px] leading-[1.4] text-agentos-subtle"
            title={productLabelFor(row, lang)}
          >
            {productLabelFor(row, lang) || t.ops.leads.noAgent}
          </p>
        </td>
        <td className="px-4 py-3.5 sm:px-5">
          <StatusSelect row={row} busy={busy} onChange={onStatus} />
          {error && (
            <p role="alert" className="mt-1.5 max-w-[200px] text-[11px] leading-[1.45] text-agentos-down">
              {t.errors.map(error)}
            </p>
          )}
        </td>
        <td className="px-4 py-3.5 text-[11.5px] leading-[1.5] text-agentos-muted sm:px-5">
          {row.source.trim() || '—'}
        </td>
        <td className="whitespace-nowrap px-4 py-3.5 sm:px-5">
          <button
            type="button"
            onClick={onToggleNotes}
            aria-expanded={notesOpen}
            className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-graphite transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {t.ops.leads.notesLabel}
          </button>
          {notesState === 'saved' && notesOpen && (
            <span role="status" className="ml-2 text-[11px] text-agentos-upText">
              {t.ops.leads.saved}
            </span>
          )}
        </td>
      </tr>

      {notesOpen && (
        <tr className="border-b border-agentos-line bg-agentos-bg/60">
          <td colSpan={10} className="px-4 pb-3.5 pt-1 sm:px-5">
            <NotesEditor
              id={`lead-notes-${row.id}`}
              value={notesDraft}
              state={notesState}
              goal={row.goal}
              onChange={onNotesDraft}
              onSubmit={onSaveNotes}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function StatusSelect({
  row,
  busy,
  onChange,
}: {
  row: AdminLeadRow;
  busy: boolean;
  onChange: (next: AdminLeadRow['status']) => void;
}) {
  const { t } = useAdminI18n();

  return (
    <select
      value={row.status}
      onChange={(event) => onChange(event.target.value as AdminLeadRow['status'])}
      disabled={busy}
      aria-label={t.ops.leads.thStatus}
      className={cn(
        'h-8 max-w-[140px] whitespace-nowrap rounded-control border px-1.5 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60',
        STATUS_PILL[row.status],
      )}
    >
      {LEAD_STATUS_IDS.map((status) => (
        <option key={status} value={status}>
          {t.ops.leads.statuses[status]}
        </option>
      ))}
    </select>
  );
}

function PhoneLink({ phone }: { phone: string }) {
  if (!phone.trim()) {
    return <span className="text-agentos-subtle">—</span>;
  }

  return (
    <a
      href={telHref(phone)}
      className="text-agentos-ink underline underline-offset-2 transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
    >
      {phone}
    </a>
  );
}

function NotesEditor({
  id,
  value,
  state,
  goal,
  onChange,
  onSubmit,
}: {
  id: string;
  value: string;
  state: NotesState;
  goal: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const { t } = useAdminI18n();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="mt-2 flex flex-col gap-2 sm:ml-auto sm:max-w-[560px]"
    >
      {goal.trim() && (
        <p className="text-[11px] leading-[1.5] text-agentos-subtle">
          {t.ops.leads.goalLabel}: {goal}
        </p>
      )}

      <label htmlFor={id} className="sr-only">
        {t.ops.leads.notesLabel}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={2}
        maxLength={1000}
        disabled={state === 'saving'}
        placeholder={t.ops.leads.notesPlaceholder}
        className="block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
      />

      <div className="flex items-center justify-end gap-2">
        {state === 'saved' && (
          <span role="status" className="text-[11px] text-agentos-upText">
            {t.ops.leads.saved}
          </span>
        )}
        <button
          type="submit"
          disabled={state === 'saving'}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
        >
          {state === 'saving' && (
            <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          )}
          {state === 'saving' ? t.ops.leads.saving : t.ops.leads.saveNotes}
        </button>
      </div>
    </form>
  );
}

/**
 * Бейдж демо/тестовой заявки: серая пилюля рядом с именем клиента. Строка
 * остаётся в таблице, но визуально не путается с живым клиентом; в метрики она
 * не входит (см. lib/leads/demo.ts).
 */
function DemoBadge() {
  const { t } = useAdminI18n();

  return (
    <span
      title={t.ops.leads.demoHint}
      className="inline-flex items-center whitespace-nowrap rounded-full border border-agentos-line bg-agentos-soft px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-muted"
    >
      {t.ops.leads.demoBadge}
    </span>
  );
}

function SegmentBadge({ segment }: { segment: LeadSegment }) {
  const { t } = useAdminI18n();
  const known = segment !== 'unknown';

  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em]',
        known
          ? 'border-agentos-ink/20 bg-agentos-soft text-agentos-graphite'
          : 'border-agentos-line bg-agentos-bg text-agentos-subtle',
      )}
    >
      {t.ops.leads.segments[segment]}
    </span>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle sm:px-5',
        className,
      )}
    >
      {children}
    </th>
  );
}

function LeadsSkeleton() {
  return (
    <div className="divide-y divide-agentos-line" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 px-4 py-4 sm:px-5">
          <div className="h-3.5 w-20 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-40 animate-pulse rounded bg-agentos-soft" />
          <div className="h-3.5 w-32 animate-pulse rounded bg-agentos-soft" />
          <div className="ml-auto h-8 w-24 animate-pulse rounded-control bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title }: { title: string }) {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
        aria-hidden="true"
      >
        <Inbox size={18} strokeWidth={1.6} />
      </span>
      <p className="mt-4 text-[14px] font-medium text-agentos-ink">{title}</p>
    </div>
  );
}
