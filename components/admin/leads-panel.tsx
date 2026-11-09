'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, Inbox, RefreshCw } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { fetchAdminLeads, updateAdminLead } from '@/lib/admin/client';
import type { AdminLeadProductOption, AdminLeadRow } from '@/lib/admin/types';
import { LEAD_SEGMENTS, type LeadSegment } from '@/lib/leads/segments';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладка «Заявки»: реальные лиды из виджета (`leads`), а не находки парсера.
 *
 * Статус меняется прямо в строке, заметка раскрывается под строкой: это
 * ежедневная работа менеджера, и уводить его в отдельную модалку ради одного
 * селекта — лишний шаг. Ответ сервера подменяет строку локально, поэтому
 * таблица не мигает и не теряет место в списке.
 *
 * ── Раскладка (тот же стандарт, что у «Клиентов») ──────────────────────────
 *
 * Было десять колонок при `min-w-[1120px]`: на 1280 и 1440 таблица уезжала в
 * горизонтальную прокрутку, а каждая ячейка ломалась на две строки. Теперь
 * семь колонок, `table-fixed` + `colgroup`, строка 56 px, бейджи — общий
 * `<Badge>` 24 px. Замер в Chromium на 1280 px: ширина 962 px (при 15 px
 * системного скроллбара — 947), прокрутки нет, все строки 56 px.
 *
 *   Получена 12 · Клиент 22.5 · Контакт 13 · Услуга·Визит 13 ·
 *   Сегмент·Агент 14.5 · Статус 14.5 · Заметка 10.5
 *
 * «Имя» и «Телефон» слиты в «Контакт» (это один человек и один способ связи),
 * «Визит» стал мета-строкой внутри «Услуги», «Источник» — мета-строкой под
 * датой: получение и канал — факты одного порядка, а отдельная колонка на 8 %
 * не влезала. «Сегмент · Агент» — самый широкий бейдж («Enterprise» — 108 px),
 * ему отданы 14.5 %. Минимальная ширина — 940 px.
 *
 * «Клиент» — компания (жирным) и email (тихим) как в таблице клиентов: одна
 * идентичность в обеих таблицах, а не две разные.
 */

const LEAD_STATUS_IDS: AdminLeadRow['status'][] = ['new', 'contacted', 'booked', 'won', 'lost'];

/**
 * Цвет статуса — только готовые токены. Opacity-модификатор на `var()`-цвете
 * (`bg-agentos-up/10`, `border-agentos-ink/25`) Tailwind не генерирует вовсе:
 * правило пропадает, и рамка молча падает в `currentColor`. Поэтому здесь нет
 * ни одного `/NN`, а `lost` — `subtle`, а не `faint`: `faint` в тексте запрещён.
 */
const STATUS_PILL: Record<AdminLeadRow['status'], string> = {
  new: 'border-agentos-line bg-agentos-soft text-agentos-ink',
  contacted: 'border-agentos-line bg-agentos-card text-agentos-graphite',
  booked: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  won: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  lost: 'border-agentos-line bg-agentos-soft text-agentos-subtle',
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

/** Длинная дата — для `title`: «2 нояб. 2026 г.». */
function dayLabel(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Короткая дата для плотной таблицы: `02.11.26` в RU, `11/02/26` в EN.
 * Порядок частей задаёт локаль, поэтому дата не читается как «месяц/день».
 */
function shortDay(value: string, lang: Language): string {
  const ms = toTime(value);
  if (ms === null) return value;
  return new Date(ms).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

/** Человеческое имя продукта для колонки «Сегмент». */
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
          <h2 id="admin-heading-leads-ops" className="text-lead font-semibold text-agentos-ink">
            {t.ops.leads.heading}
          </h2>
          <p className="mt-1 max-w-[620px] text-caption text-agentos-muted">{t.ops.leads.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-card px-2.5 text-meta tabular-nums text-agentos-muted">
            {t.ops.leads.countLabel(rows.length)}
          </span>

          <label htmlFor="admin-leads-status" className="sr-only">
            {t.ops.leads.filterAria}
          </label>
          <select
            id="admin-leads-status"
            value={statusFilter}
            onChange={(event) => changeFilter(event.target.value as FilterId)}
            className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-meta text-agentos-graphite focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite"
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
            className="h-8 rounded-control border border-agentos-line bg-agentos-card px-2 text-meta text-agentos-graphite focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite"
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
            className="h-8 max-w-[220px] rounded-control border border-agentos-line bg-agentos-card px-2 text-meta text-agentos-graphite focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite"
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
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
            {t.common.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-4 py-3 text-caption text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={16} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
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
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down"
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
            <table className="w-full min-w-[940px] table-fixed border-collapse text-left">
              <caption className="sr-only">{t.ops.leads.heading}</caption>
              <colgroup>
                <col className="w-[12%]" />
                <col className="w-[22.5%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[14.5%]" />
                <col className="w-[14.5%]" />
                <col className="w-[10.5%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-agentos-line bg-agentos-soft">
                  <Th className="whitespace-normal">{t.ops.leads.thDate}</Th>
                  <Th>{t.ops.leads.thClient}</Th>
                  <Th>{t.ops.leads.thContact}</Th>
                  <Th className="whitespace-normal">{`${t.ops.leads.thService} · ${t.ops.leads.thVisit}`}</Th>
                  <Th className="whitespace-normal">{t.ops.leads.thSegmentAgent}</Th>
                  <Th>{t.ops.leads.thStatus}</Th>
                  <Th className="text-right">{t.ops.leads.notesLabel}</Th>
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
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-small font-medium text-agentos-ink">
                          {row.name.trim() || row.accountEmail || '—'}
                        </p>
                        {row.isDemo && (
                          <Badge size="sm" tone="muted" title={t.ops.leads.demoHint}>
                            {t.ops.leads.demoBadge}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 whitespace-nowrap text-meta tabular-nums text-agentos-subtle">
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
                      <dt className="text-eyebrow uppercase text-agentos-subtle">
                        {t.ops.leads.thClient}
                      </dt>
                      <dd className="mt-0.5 truncate text-caption text-agentos-graphite">
                        {row.accountName.trim() || row.accountEmail || '—'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-eyebrow uppercase text-agentos-subtle">
                        {t.ops.leads.thPhone}
                      </dt>
                      <dd className="mt-0.5 truncate text-caption text-agentos-graphite">
                        <PhoneLink phone={row.phone} />
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-eyebrow uppercase text-agentos-subtle">
                        {t.ops.leads.thService}
                      </dt>
                      <dd className="mt-0.5 truncate text-caption text-agentos-graphite">
                        {row.service.trim() || t.ops.leads.noService}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-eyebrow uppercase text-agentos-subtle">
                        {t.ops.leads.thVisit}
                      </dt>
                      <dd className="mt-0.5 truncate text-caption text-agentos-graphite">
                        {row.visitDate.trim() || t.ops.leads.noVisit}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-eyebrow uppercase text-agentos-subtle">
                        {t.ops.leads.thSegmentAgent}
                      </dt>
                      <dd className="mt-0.5">
                        <SegmentBadge segment={row.segment} />
                        <p className="mt-1 truncate text-meta text-agentos-subtle">
                          {productLabelFor(row, lang) || t.ops.leads.noAgent}
                        </p>
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-eyebrow uppercase text-agentos-subtle">
                        {t.ops.leads.thSource}
                      </dt>
                      <dd className="mt-0.5 truncate text-caption text-agentos-graphite">
                        {row.source.trim() || '—'}
                      </dd>
                    </div>
                  </dl>

                  {rowMessage && (
                    <p role="alert" className="mt-2 whitespace-normal text-meta text-agentos-down">
                      {t.errors.map(rowMessage)}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleNotes(row)}
                      aria-expanded={notesOpenId === row.id}
                      className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-graphite transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite"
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
  const product = productLabelFor(row, lang);
  const created = dayLabel(row.createdAt, lang);

  return (
    <>
      <tr className="h-14 whitespace-nowrap border-b border-agentos-line last:border-0 hover:bg-agentos-soft">
        <td className="px-3 align-middle">
          <span className="block text-meta tabular-nums text-agentos-graphite" title={created}>
            {shortDay(row.createdAt, lang)}
          </span>
          <span className="mt-0.5 block truncate text-meta text-agentos-subtle" title={row.source}>
            {row.source.trim() || '—'}
          </span>
        </td>

        <td className="px-3 align-middle">
          <div className="flex min-w-0 items-center gap-1.5">
            <p
              className="truncate text-small font-medium text-agentos-ink"
              title={row.accountName.trim() || row.accountEmail}
            >
              {row.accountName.trim() || '—'}
            </p>
            {row.isDemo && (
              <Badge size="sm" tone="muted" title={t.ops.leads.demoHint}>
                {t.ops.leads.demoBadge}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 truncate text-meta text-agentos-subtle" title={row.accountEmail}>
            {row.accountEmail}
          </p>
        </td>

        <td className="px-3 align-middle">
          <p className="truncate text-small text-agentos-graphite" title={row.name.trim()}>
            {row.name.trim() || '—'}
          </p>
          <p className="mt-0.5 truncate text-meta">
            <PhoneLink phone={row.phone} />
          </p>
        </td>

        <td className="px-3 align-middle">
          <p className="truncate text-caption text-agentos-graphite" title={row.service}>
            {row.service.trim() || t.ops.leads.noService}
          </p>
          {/* Визит без подписи: «визит» объясняет заголовок колонки. С подписью
              строка не влезает в 13 % и обрезает как раз время визита. */}
          <p
            className="mt-0.5 truncate text-meta text-agentos-subtle"
            title={`${t.ops.leads.thVisit}: ${row.visitDate.trim() || t.ops.leads.noVisit}`}
          >
            {row.visitDate.trim() || t.ops.leads.noVisit}
          </p>
        </td>

        <td className="px-3 align-middle">
          <SegmentBadge segment={row.segment} />
          <p className="mt-1 truncate text-meta text-agentos-subtle" title={product}>
            {product || t.ops.leads.noAgent}
          </p>
        </td>

        <td className="px-3 align-middle">
          <StatusSelect row={row} busy={busy} onChange={onStatus} />
          {error && (
            <p
              role="alert"
              className="mt-1 whitespace-normal break-words text-meta leading-snug text-agentos-down"
            >
              {t.errors.map(error)}
            </p>
          )}
        </td>

        <td className="px-3 text-right align-middle">
          <button
            type="button"
            onClick={onToggleNotes}
            aria-expanded={notesOpen}
            className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-graphite transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite"
          >
            {t.ops.leads.notesLabel}
          </button>
        </td>
      </tr>

      {notesOpen && (
        <tr className="border-b border-agentos-line bg-agentos-soft">
          <td colSpan={7} className="whitespace-normal px-4 pb-3.5 pt-1 sm:px-5">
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
        'h-8 w-full whitespace-nowrap rounded-control border px-1.5 text-meta font-medium focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60',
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
      title={phone}
      className="text-agentos-ink underline underline-offset-2 transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite"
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
        <p className="text-meta text-agentos-subtle">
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
        className="block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-caption text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-graphite disabled:opacity-60"
      />

      <div className="flex items-center justify-end gap-2">
        {state === 'saved' && (
          <span role="status" className="text-meta text-agentos-upText">
            {t.ops.leads.saved}
          </span>
        )}
        <button
          type="submit"
          disabled={state === 'saving'}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-graphite disabled:opacity-60"
        >
          {state === 'saving' && (
            <ThinkingOrb state="working" size={20} label="Загрузка" />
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
function SegmentBadge({ segment }: { segment: LeadSegment }) {
  const { t } = useAdminI18n();
  const known = segment !== 'unknown';

  return (
    <Badge tone={known ? 'accent' : 'muted'} truncate>
      {t.ops.leads.segments[segment]}
    </Badge>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        'whitespace-nowrap px-3 py-2.5 text-eyebrow uppercase text-agentos-subtle',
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
        <div key={index} className="flex h-14 items-center gap-6 px-4 sm:px-5">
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
      <p className="mt-4 text-ui font-medium text-agentos-ink">{title}</p>
    </div>
  );
}
