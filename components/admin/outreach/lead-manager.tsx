'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';
import type { OutreachProspect, ProspectLocale, ProspectStatus } from '@/lib/outreach/types';
import { PROSPECT_LOCALES, PROSPECT_STATUSES } from '@/lib/outreach/types';
import {
  deleteAdminProspect,
  fetchAdminProspects,
  importAdminProspects,
  runAdminAgent,
  updateAdminProspect,
  type AdminOutreachImportSummary,
} from '@/lib/admin/client';

/** Что оператор правит в панели: контактные поля плюс статус жизненного цикла. */
interface ProspectDraft {
  companyName: string;
  campaign: string;
  city: string;
  category: string;
  website: string;
  phone: string;
  email: string;
  instagram: string;
  locale: ProspectLocale;
  status: ProspectStatus;
  notes: string;
}

/** Статус проспекта — чип на семантических токенах, не на HEX. */
const STATUS_CHIP: Record<ProspectStatus, string> = {
  new: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  drafted: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  skipped: 'border-agentos-line bg-agentos-bg text-agentos-faint',
  replied: 'border-agentos-llmLine bg-agentos-llmSoft text-agentos-llmText',
  suppressed: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

const CHIP_CLASS =
  'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-[10.5px] font-medium';

const FIELD_CLASS =
  'h-9 w-full rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[12px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink';

const LABEL_CLASS =
  'mb-1 block text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-subtle';

function draftFrom(prospect: OutreachProspect): ProspectDraft {
  return {
    companyName: prospect.companyName,
    campaign: prospect.campaign,
    city: prospect.city,
    category: prospect.category,
    website: prospect.website,
    phone: prospect.phone,
    email: prospect.email,
    instagram: prospect.instagram,
    locale: prospect.locale,
    status: prospect.status,
    notes: prospect.notes,
  };
}

/**
 * «Лид-менеджер»: импорт CSV/TSV/JSON, правка контактов и запуск Hunter по
 * отмеченным строкам.
 *
 * Живёт подвкладкой «Агентов», а не отдельной вкладкой верхнего уровня: это тот
 * же пайплайн Hunter, а порядок верхних вкладок закреплён тестом. Импорт
 * выполняет сервер (`/api/admin/outreach/import`); панель только показывает
 * счётчики и список ошибок по строкам, чтобы оператор видел, что именно не
 * легло в базу.
 */
export default function LeadManager({
  hunterAgentId = null,
}: {
  /** id агента outreach-hunter; null — запуск недоступен. */
  hunterAgentId?: string | null;
}) {
  const { t } = useAdminI18n();
  const copy = t.leadManager;

  const [prospects, setProspects] = useState<OutreachProspect[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<AdminOutreachImportSummary | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProspectDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const [running, setRunning] = useState(false);
  const [runStats, setRunStats] = useState<{
    created: number;
    existing: number;
    skipped: number;
    failed: number;
    targeted: number;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await fetchAdminProspects();
    if (result.ok) {
      setProspects(result.prospects);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchAdminProspects().then((result) => {
      if (cancelled) return;
      if (result.ok) setProspects(result.prospects);
      else setError(result.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = prospects.filter((prospect) => {
    if (!normalizedSearch) return true;
    return `${prospect.companyName} ${prospect.website} ${prospect.phone}`
      .toLowerCase()
      .includes(normalizedSearch);
  });

  const selectedRows = prospects.filter((prospect) => selectedIds.has(prospect.id));
  const selectedNew = selectedRows.filter((prospect) => prospect.status === 'new');
  const ineligible = selectedRows.length - selectedNew.length;
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((prospect) => selectedIds.has(prospect.id));

  const toggleRow = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelectedIds(new Set(filtered.map((prospect) => prospect.id)));
  }, [filtered]);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const pickFile = useCallback((files: FileList | null) => {
    const file = files?.[0] ?? null;
    if (!file) return;
    setPendingFile(file);
    setImportSummary(null);
    setError('');
  }, []);

  const runImport = useCallback(async () => {
    if (!pendingFile) return;
    setImporting(true);
    setError('');
    const result = await importAdminProspects(pendingFile);
    setImporting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setImportSummary(result.result);
    setPendingFile(null);
    await load();
  }, [pendingFile, load]);

  const beginEdit = useCallback((prospect: OutreachProspect) => {
    setEditingId(prospect.id);
    setDraft(draftFrom(prospect));
    setError('');
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setDraft(null);
  }, []);

  const saveDraft = useCallback(async () => {
    if (!editingId || !draft) return;
    setSaving(true);
    setError('');
    const result = await updateAdminProspect(editingId, {
      companyName: draft.companyName,
      campaign: draft.campaign,
      city: draft.city,
      category: draft.category,
      website: draft.website,
      phone: draft.phone,
      email: draft.email,
      instagram: draft.instagram,
      locale: draft.locale,
      status: draft.status,
      notes: draft.notes,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    cancelEdit();
    await load();
  }, [editingId, draft, cancelEdit, load]);

  const removeRow = useCallback(
    (prospect: OutreachProspect) => {
      if (!window.confirm(copy.deleteConfirm(prospect.companyName))) return;
      void deleteAdminProspect(prospect.id).then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setSelectedIds((current) => {
          const next = new Set(current);
          next.delete(prospect.id);
          return next;
        });
        void load();
      });
    },
    [copy.deleteConfirm, load],
  );

  const runHunter = useCallback(async () => {
    if (!hunterAgentId || selectedNew.length === 0) return;
    if (ineligible > 0 && !window.confirm(copy.runIneligible(ineligible))) return;

    setRunning(true);
    setError('');
    setRunStats(null);
    const result = await runAdminAgent(hunterAgentId, undefined, {
      prospectIds: selectedNew.map((prospect) => prospect.id),
    });
    setRunning(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRunStats(result.outreach ?? null);
    setSelectedIds(new Set());
    await load();
  }, [hunterAgentId, selectedNew, ineligible, copy.runIneligible, load]);

  const busy = loading || importing || saving || running;

  return (
    <section className="space-y-4" aria-busy={busy}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            id="admin-heading-leads"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-0.5 text-[12px] text-agentos-muted">{copy.subtitle}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={busy}
          className="whitespace-nowrap"
        >
          <RefreshCw size={13} strokeWidth={1.7} aria-hidden="true" />
          {copy.refresh}
        </Button>
      </div>

      {/* Импорт: зона перетаскивания + выбор файла + кнопка импорта. */}
      <div
        onDragOver={(event: DragEvent<HTMLDivElement>) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event: DragEvent<HTMLDivElement>) => {
          event.preventDefault();
          setDragging(false);
          pickFile(event.dataTransfer.files);
        }}
        className={cn(
          'rounded-agentos border border-dashed p-4 transition-colors',
          dragging
            ? 'border-agentos-ink bg-agentos-soft'
            : 'border-agentos-line bg-agentos-bg',
        )}
      >
        <div className="flex items-center gap-2">
          <FileUp size={15} strokeWidth={1.7} className="text-agentos-muted" aria-hidden="true" />
          <p className="text-[12px] font-medium text-agentos-ink">{copy.uploadTitle}</p>
        </div>
        <p className="mt-1 text-[11px] text-agentos-subtle">{copy.uploadHint}</p>
        <p className="mt-1 text-[10.5px] text-agentos-faint">{copy.limits}</p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="whitespace-nowrap"
          >
            {copy.chooseFile}
          </Button>

          {pendingFile && (
            <>
              <span className="text-[11px] text-agentos-muted">
                {copy.fileSelected(pendingFile.name)}
              </span>
              <Button
                size="sm"
                onClick={() => void runImport()}
                disabled={busy}
                className="whitespace-nowrap"
              >
                {importing ? (
                  <>
                    <Loader2 size={13} strokeWidth={1.7} className="animate-spin" aria-hidden="true" />
                    {copy.importing}
                  </>
                ) : (
                  copy.importButton
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPendingFile(null)}
                disabled={busy}
                className="whitespace-nowrap"
              >
                {copy.cancel}
              </Button>
            </>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.tsv,.json,text/csv,application/json"
          className="hidden"
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            pickFile(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      {importSummary && (
        <div
          role="status"
          className="rounded-agentos border border-agentos-upLine bg-agentos-upSoft p-3"
        >
          <p className="text-[11.5px] font-medium text-agentos-upText">
            {copy.importSummary(
              importSummary.inserted,
              importSummary.updated,
              importSummary.skipped,
              importSummary.total,
            )}
          </p>
          {importSummary.errors.length > 0 && (
            <div className="mt-1 text-[11px] text-agentos-down">
              <p>{copy.importErrors(importSummary.errors.length)}</p>
              <ul className="mt-1 list-disc pl-4">
                {importSummary.errors.slice(0, 5).map((item) => (
                  <li key={`${item.line}-${item.message}`}>
                    {copy.importErrorLine(item.line, item.message)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {importSummary.truncated && (
            <p className="mt-1 text-[11px] text-agentos-subtle">{copy.importTruncated}</p>
          )}
        </div>
      )}

      {/* Инлайн-правка: панель над таблицей, без модалки. */}
      {draft && editingId && (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <h3 className="text-[13px] font-semibold text-agentos-ink">{copy.editTitle}</h3>
          <p className="mt-0.5 text-[10.5px] text-agentos-subtle">{copy.editHint}</p>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.companyName}</span>
              <input
                className={FIELD_CLASS}
                value={draft.companyName}
                onChange={(event) => setDraft({ ...draft, companyName: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.campaign}</span>
              <input
                className={FIELD_CLASS}
                value={draft.campaign}
                onChange={(event) => setDraft({ ...draft, campaign: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.city}</span>
              <input
                className={FIELD_CLASS}
                value={draft.city}
                onChange={(event) => setDraft({ ...draft, city: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.category}</span>
              <input
                className={FIELD_CLASS}
                value={draft.category}
                onChange={(event) => setDraft({ ...draft, category: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.website}</span>
              <input
                className={FIELD_CLASS}
                value={draft.website}
                onChange={(event) => setDraft({ ...draft, website: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.phone}</span>
              <input
                className={FIELD_CLASS}
                value={draft.phone}
                onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.email}</span>
              <input
                className={FIELD_CLASS}
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.instagram}</span>
              <input
                className={FIELD_CLASS}
                value={draft.instagram}
                onChange={(event) => setDraft({ ...draft, instagram: event.target.value })}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.locale}</span>
              <select
                className={FIELD_CLASS}
                value={draft.locale}
                onChange={(event) =>
                  setDraft({ ...draft, locale: event.target.value as ProspectLocale })
                }
              >
                {PROSPECT_LOCALES.map((locale) => (
                  <option key={locale} value={locale}>
                    {copy.locales[locale]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.fields.status}</span>
              <select
                className={FIELD_CLASS}
                value={draft.status}
                onChange={(event) =>
                  setDraft({ ...draft, status: event.target.value as ProspectStatus })
                }
              >
                {PROSPECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {t.pipeline.prospectStatuses[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2 lg:col-span-3">
              <span className={LABEL_CLASS}>{copy.fields.notes}</span>
              <textarea
                className={cn(FIELD_CLASS, 'h-20 resize-y py-2')}
                value={draft.notes}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => void saveDraft()}
              disabled={busy || !draft.companyName.trim()}
              className="whitespace-nowrap"
            >
              {saving ? (
                <>
                  <Loader2 size={13} strokeWidth={1.7} className="animate-spin" aria-hidden="true" />
                  {copy.saving}
                </>
              ) : (
                copy.save
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={cancelEdit}
              disabled={busy}
              className="whitespace-nowrap"
            >
              {copy.cancel}
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full max-w-xs">
          <Input
            type="search"
            placeholder={copy.searchPlaceholder}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={copy.searchPlaceholder}
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={allVisibleSelected ? clearSelection : selectAllVisible}
          disabled={busy || filtered.length === 0}
          className="whitespace-nowrap"
        >
          {allVisibleSelected ? copy.deselectAll : copy.selectAll}
        </Button>
        {selectedRows.length > 0 && (
          <span className="text-[11px] text-agentos-muted">
            {copy.selectedCount(selectedRows.length)}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-agentos border border-agentos-line">
        <table className="w-full min-w-[720px] border-collapse text-left text-[11.5px]">
          <thead>
            <tr className="border-b border-agentos-line text-[9.5px] uppercase tracking-[0.1em] text-agentos-subtle">
              <th scope="col" className="w-8 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={allVisibleSelected ? clearSelection : selectAllVisible}
                  aria-label={copy.selectAll}
                  className="h-3.5 w-3.5 accent-agentos-ink"
                />
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {copy.columns.company}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {copy.columns.website}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {copy.columns.phone}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {copy.columns.status}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {copy.columns.actions}
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-3 text-agentos-subtle">
                  {loading
                    ? copy.loading
                    : prospects.length === 0
                      ? `${copy.empty} ${copy.emptyHint}`
                      : copy.searchEmpty}
                </td>
              </tr>
            )}
            {filtered.map((prospect) => {
              const checked = selectedIds.has(prospect.id);
              return (
                <tr
                  key={prospect.id}
                  className="border-b border-agentos-line transition-colors last:border-0 hover:bg-agentos-soft"
                >
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRow(prospect.id)}
                      aria-label={copy.selectRow(prospect.companyName)}
                      className="h-3.5 w-3.5 accent-agentos-ink"
                    />
                  </td>
                  <td
                    className="max-w-[220px] truncate px-3 py-2 font-medium text-agentos-ink"
                    title={prospect.companyName}
                  >
                    {prospect.companyName}
                  </td>
                  <td
                    className="max-w-[200px] truncate px-3 py-2 text-agentos-muted"
                    title={prospect.website}
                  >
                    {prospect.website || copy.noData}
                  </td>
                  <td
                    className="max-w-[160px] truncate px-3 py-2 font-mono tabular-nums text-agentos-muted"
                    title={prospect.phone}
                  >
                    {prospect.phone || copy.noData}
                  </td>
                  <td className="px-3 py-2">
                    <span className={cn(CHIP_CLASS, STATUS_CHIP[prospect.status])}>
                      {t.pipeline.prospectStatuses[prospect.status]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => beginEdit(prospect)}
                      disabled={busy}
                      aria-label={copy.edit}
                      title={copy.edit}
                      className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[10.5px] font-medium text-agentos-ink transition-colors hover:border-agentos-ink disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Pencil size={11} strokeWidth={1.7} aria-hidden="true" />
                      {copy.edit}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRow(prospect)}
                      disabled={busy}
                      aria-label={copy.delete}
                      title={copy.delete}
                      className="ml-1 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[10.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-down hover:text-agentos-down disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Trash2 size={11} strokeWidth={1.7} aria-hidden="true" />
                      {copy.delete}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => void runHunter()}
          disabled={busy || !hunterAgentId || selectedNew.length === 0}
          className="whitespace-nowrap"
          title={copy.runHint}
        >
          {running ? (
            <>
              <Loader2 size={13} strokeWidth={1.7} className="animate-spin" aria-hidden="true" />
              {copy.running}
            </>
          ) : (
            <>
              <Play size={13} strokeWidth={1.7} aria-hidden="true" />
              {copy.runHunter}
            </>
          )}
        </Button>
        <span className="text-[11px] text-agentos-subtle">
          {hunterAgentId ? copy.runHint : copy.hunterMissing}
        </span>
      </div>

      {ineligible > 0 && (
        <p className="text-[11px] text-agentos-subtle">{copy.runIneligible(ineligible)}</p>
      )}

      {runStats && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-agentos border border-agentos-upLine bg-agentos-upSoft p-3"
        >
          <CheckCircle2
            size={14}
            strokeWidth={1.7}
            className="mt-0.5 shrink-0 text-agentos-upText"
            aria-hidden="true"
          />
          <div>
            <p className="text-[11.5px] font-medium text-agentos-upText">
              {copy.runResult(
                runStats.created,
                runStats.existing,
                runStats.skipped,
                runStats.failed,
              )}
            </p>
            <p className="mt-0.5 text-[10.5px] text-agentos-subtle">
              {copy.runNotice(runStats.targeted)}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-agentos border border-agentos-downLine bg-agentos-downSoft p-3"
        >
          <AlertTriangle
            size={14}
            strokeWidth={1.7}
            className="mt-0.5 shrink-0 text-agentos-down"
            aria-hidden="true"
          />
          <p className="text-[11.5px] text-agentos-down">{error}</p>
        </div>
      )}
    </section>
  );
}
