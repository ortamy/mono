'use client';

import { useCallback, useEffect, useState } from 'react';
import { Info, RefreshCw } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { fetchAdminPipeline } from '@/lib/admin/client';
import { humanizeDuration } from '@/lib/agents/pipeline-format';
import type {
  PipelineDraftRow,
  PipelineProspectRow,
  PipelineSnapshot,
  PipelineStageId,
  PipelineWarning,
} from '@/lib/agents/pipeline';
import type { AgentDraft } from '@/lib/agents/action-types';
import type { ProspectStatus } from '@/lib/outreach/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import PipelineGraph from './pipeline-graph';
import { Card } from './ui';

/**
 * Вкладка «Пайплайн»: один экран про путь Hunter.
 *
 * Данные приходят одним снимком с `GET /api/admin/agents/pipeline` — сервер
 * сам считает стадии и медианы по меткам времени. Панель ничего не досчитывает
 * и не выдумывает: где метрики нет, там прочерк и подпись «в базу не пишется».
 * Это осознанно: токенов, стоимости и длительности прогона в схеме нет (см.
 * комментарий в `lib/agents/pipeline.ts`), а рисовать ноль вместо них —
 * значит врать в дашборде.
 *
 * Граф вынесен в `pipeline-graph.tsx`, разбор стадии — здесь: клик по узлу
 * меняет только таблицу под графом, повторный запрос не нужен.
 */

const SECONDARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-wait disabled:opacity-60';

/** Цвета статуса черновика: semantic-токены, не HEX (тема переключается). */
const DRAFT_STATUS_CLASS: Record<AgentDraft['status'], string> = {
  pending: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  approved: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  rejected: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

/** Статус проспекта: «новый» ещё не трогали, «черновик» — уже обработан. */
const PROSPECT_STATUS_CLASS: Record<ProspectStatus, string> = {
  new: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  drafted: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  skipped: 'border-agentos-line bg-agentos-bg text-agentos-faint',
  replied: 'border-agentos-llmLine bg-agentos-llmSoft text-agentos-llmText',
  suppressed: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

/** Статус прогона Hunter: тот же набор, что упал бы в `agent_runs.status`. */
const RUN_STATUS_CLASS: Record<PipelineSnapshot['recentRuns'][number]['status'], string> = {
  running: 'bg-agentos-warn',
  success: 'bg-agentos-up',
  failed: 'bg-agentos-down',
  timeout: 'bg-agentos-down',
};

const CHIP_CLASS =
  'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-[10.5px] font-medium';

/** Дата и время в поясе Тбилиси: фиксированный пояс, чтобы не ловить гидрацию. */
function formatWhen(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tbilisi',
  });
}

export default function PipelinePanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const copy = t.pipeline;

  const [snapshot, setSnapshot] = useState<PipelineSnapshot | null>(null);
  // Стартуем в загрузке: панель монтируется скрытой вместе с дашбордом, а к
  // моменту открытия вкладки либо придут данные, либо ошибка — промежуточного
  // кадра с пустым «нажмите стадию» не будет.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** Открытая стадия: по умолчанию первая, разбор показывается сразу. */
  const [selected, setSelected] = useState<PipelineStageId>('prospect');
  /** Первую загрузку делаем только при открытии вкладки, как в других панелях. */
  const [loaded, setLoaded] = useState(false);

  const durationText = useCallback(
    (ms: number) => {
      const duration = humanizeDuration(ms);
      return `${duration.value} ${copy.units[duration.unit]}`;
    },
    [copy.units],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    const result = await fetchAdminPipeline();

    if (result.ok) {
      setSnapshot(result.snapshot);
    } else {
      // Текст сервера информативнее своего: там может быть неприменённая 044.
      setError(result.error || copy.errorFallback);
    }
    setLoading(false);
  }, [copy.errorFallback]);

  useEffect(() => {
    if (!active || loaded) return;
    let cancelled = false;

    // setState — только после await: синхронный setState в эффекте запрещён
    // правилом react-hooks/set-state-in-effect.
    void fetchAdminPipeline().then((result) => {
      if (cancelled) return;
      if (result.ok) setSnapshot(result.snapshot);
      else setError(result.error || copy.errorFallback);
      setLoading(false);
      setLoaded(true);
    });

    return () => {
      cancelled = true;
    };
  }, [active, copy.errorFallback, loaded]);

  const warningText = (warning: PipelineWarning): string =>
    warning === 'sampled' ? copy.warningSampled : copy.warningAgentMissing;

  return (
    <section aria-labelledby="admin-heading-pipeline">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-heading-pipeline"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[620px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className={SECONDARY_BUTTON_CLASS}
        >
          {loading ? (
            <ThinkingOrb state="working" size={20} label="Загрузка" />
          ) : (
            <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
          )}
          {copy.refresh}
        </button>
      </div>

      {error && (
        <Card className="mb-3">
          <p role="alert" className="px-4 py-3 text-[12px] leading-[1.6] text-agentos-down">
            {error}
          </p>
        </Card>
      )}

      {!snapshot && loading && (
        <Card>
          <p className="px-4 py-6 text-center text-[12px] text-agentos-muted">{copy.loading}</p>
        </Card>
      )}

      {snapshot && (
        <>
          <Card className="mb-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
              <span className="text-[10px] uppercase tracking-[0.14em] text-agentos-subtle">
                {copy.lastRunTitle}
              </span>

              {snapshot.lastRun ? (
                <>
                  <span
                    className={cn(
                      CHIP_CLASS,
                      snapshot.lastRun.status === 'success'
                        ? 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                        : snapshot.lastRun.status === 'running'
                          ? 'border-agentos-line bg-agentos-soft text-agentos-muted'
                          : 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
                    )}
                  >
                    {copy.runStatuses[snapshot.lastRun.status]}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-agentos-muted">
                    {formatWhen(snapshot.lastRun.createdAt, lang)}
                  </span>
                  <span className="text-[11px] text-agentos-muted">
                    {snapshot.lastRun.valueGenerated ? copy.runValue : copy.runNoValue}
                  </span>
                </>
              ) : (
                <span className="text-[11px] text-agentos-subtle">{copy.noRuns}</span>
              )}

              {snapshot.recentRuns.length > 1 && (
                <span className="ml-auto flex items-center gap-1" aria-hidden="true">
                  {snapshot.recentRuns.map((run) => (
                    <span
                      key={run.id}
                      title={`${copy.runStatuses[run.status]} · ${formatWhen(run.createdAt, lang)}`}
                      className={cn('h-1.5 w-1.5 rounded-full', RUN_STATUS_CLASS[run.status])}
                    />
                  ))}
                </span>
              )}
            </div>

            {snapshot.lastRun?.summary && (
              <p
                title={snapshot.lastRun.summary}
                className="line-clamp-2 border-t border-agentos-line px-4 py-2 text-[11px] leading-[1.5] text-agentos-subtle"
              >
                {snapshot.lastRun.summary}
              </p>
            )}
          </Card>

          {snapshot.totalProspects === 0 && (
            <Card className="mb-3">
              <p className="px-4 py-3 text-[12px] leading-[1.6] text-agentos-muted">
                <span className="font-medium text-agentos-ink">{copy.empty}. </span>
                {copy.emptyHint}
              </p>
            </Card>
          )}

          <PipelineGraph snapshot={snapshot} selected={selected} onSelect={setSelected} />

          {snapshot.warnings.length > 0 && (
            <Card className="mt-3">
              <div className="flex flex-col gap-1.5 px-4 py-3">
                {snapshot.warnings.map((warning) => (
                  <p
                    key={warning}
                    className="flex items-start gap-1.5 text-[11px] leading-[1.5] text-agentos-muted"
                  >
                    <Info size={11} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{warningText(warning)}</span>
                  </p>
                ))}
              </div>
            </Card>
          )}

          <Card className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-4 py-3">
              <h3 className="text-[13px] font-medium tracking-[-0.2px] text-agentos-ink">
                {copy.inspectorTitle}: {copy.stages[selected].label}
              </h3>
              <span className="text-[11px] text-agentos-subtle">{copy.inspectorHint}</span>
            </div>

            <div className="overflow-x-auto">
              {selected === 'prospect' || selected === 'enrich' ? (
                <ProspectTable
                  rows={
                    selected === 'enrich'
                      ? [...snapshot.prospects]
                          .filter((row) => row.enrichMs !== null)
                          .sort((left, right) => (right.enrichMs ?? 0) - (left.enrichMs ?? 0))
                      : snapshot.prospects
                  }
                  lang={lang}
                  durationText={durationText}
                />
              ) : (
                <DraftTable
                  rows={snapshot.drafts}
                  mode={selected === 'queue' ? 'queue' : 'draft'}
                  lang={lang}
                  durationText={durationText}
                />
              )}
            </div>
          </Card>
        </>
      )}
    </section>
  );
}

/** Таблица проспектов: одна для «Проспекта» и «Обогащения», различается колонками. */
function ProspectTable({
  rows,
  lang,
  durationText,
}: {
  rows: PipelineProspectRow[];
  lang: string;
  durationText: (ms: number) => string;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipeline;

  return (
    <table className="w-full min-w-[720px] border-collapse text-left text-[11.5px]">
      <thead>
        <tr className="border-b border-agentos-line text-[9.5px] uppercase tracking-[0.1em] text-agentos-subtle">
          <th scope="col" className="px-4 py-2 font-medium">
            {copy.prospectColumns.name}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.prospectColumns.city}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.prospectColumns.status}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.prospectColumns.email}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.prospectColumns.created}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.prospectColumns.enriched}
          </th>
          <th scope="col" className="px-4 py-2 font-medium">
            {copy.prospectColumns.facts}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr>
            <td colSpan={7} className="px-4 py-3 text-agentos-subtle">
              {copy.emptyRow}
            </td>
          </tr>
        )}
        {rows.map((row) => (
          <tr
            key={row.id}
            className="border-b border-agentos-line transition-colors last:border-0 hover:bg-agentos-soft"
          >
            <td className="max-w-[200px] truncate px-4 py-2 font-medium text-agentos-ink" title={row.companyName}>
              {row.companyName}
            </td>
            <td className="px-3 py-2 text-agentos-muted">{row.city}</td>
            <td className="px-3 py-2">
              <span className={cn(CHIP_CLASS, PROSPECT_STATUS_CLASS[row.status])}>
                {copy.prospectStatuses[row.status]}
              </span>
            </td>
            <td
              className="max-w-[180px] truncate px-3 py-2 text-agentos-muted"
              title={row.email || undefined}
            >
              {row.email || copy.noData}
            </td>
            <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-agentos-muted">
              {formatWhen(row.createdAt, lang)}
            </td>
            <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums">
              {row.enrichMs === null ? (
                <span className="text-agentos-faint">{copy.noData}</span>
              ) : (
                <span className="text-agentos-ink">{durationText(row.enrichMs)}</span>
              )}
            </td>
            <td
              className="max-w-[220px] truncate px-4 py-2 text-agentos-subtle"
              title={row.siteTitle || undefined}
            >
              {row.siteTitle || copy.noData}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Таблица черновиков: режим `queue` показывает ожидание и исполнение, режим
 * `draft` — время генерации. Строки одни и те же, меняются только колонки.
 */
function DraftTable({
  rows,
  mode,
  lang,
  durationText,
}: {
  rows: PipelineDraftRow[];
  mode: 'draft' | 'queue';
  lang: string;
  durationText: (ms: number) => string;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipeline;
  const isQueue = mode === 'queue';

  return (
    <table className="w-full min-w-[620px] border-collapse text-left text-[11.5px]">
      <thead>
        <tr className="border-b border-agentos-line text-[9.5px] uppercase tracking-[0.1em] text-agentos-subtle">
          <th scope="col" className="px-4 py-2 font-medium">
            {copy.draftColumns.company}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.draftColumns.status}
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            {copy.draftColumns.created}
          </th>
          <th scope="col" className="px-4 py-2 font-medium">
            {isQueue ? copy.queueColumns.wait : copy.draftColumns.llm}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr>
            <td colSpan={4} className="px-4 py-3 text-agentos-subtle">
              {copy.emptyRow}
            </td>
          </tr>
        )}
        {rows.map((row) => {
          const ms = isQueue ? row.waitMs : row.llmMs;

          return (
            <tr
              key={row.id}
              className="border-b border-agentos-line transition-colors last:border-0 hover:bg-agentos-soft"
            >
              <td
                className="max-w-[220px] truncate px-4 py-2 font-medium text-agentos-ink"
                title={row.companyName}
              >
                {row.companyName}
              </td>
              <td className="px-3 py-2">
                <span className={cn(CHIP_CLASS, DRAFT_STATUS_CLASS[row.status])}>
                  {copy.draftStatuses[row.status]}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-agentos-muted">
                {formatWhen(row.createdAt, lang)}
              </td>
              <td className="whitespace-nowrap px-4 py-2 font-mono tabular-nums">
                {ms === null ? (
                  <span className="text-agentos-faint" title={copy.medianMissing}>
                    {copy.noData}
                  </span>
                ) : (
                  <span className="text-agentos-ink">{durationText(ms)}</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
