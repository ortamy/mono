'use client';

/**
 * Карточка AEO-Агента для сетки `/admin/agents`.
 *
 * Два действия живут рядом и не спорят:
 *   • «Открыть отчёт» (основная) — модалка с дашбордом поверх сетки, URL не
 *     меняется, фильтры и вкладка остаются;
 *   • «Запустить» (вторичная, контурная) — форма нового аудита с предзаполненным
 *     сайтом. Доступна и после завершения отчёта: повторный аудит — нормальный
 *     сценарий, а не скрытая возможность.
 *
 * Запуск больше не уводит на страницу: `onSuccess` открывает модалку отчёта
 * (для 201 — новый прогон, для 409 — уже идущий). Deep link
 * `/admin/agents/aeo/[id]` остаётся для прямых ссылок.
 *
 * Статус карточка узнаёт сама: `GET /api/aeo-agent?limit=1`. После закрытия
 * модалки список перезапрашивается, иначе балл остался бы вчерашним.
 */

import { useCallback, useEffect, useState } from 'react';
import { Bot, Play, RefreshCw } from 'lucide-react';

import { AUDIT_BAND_META } from '@/data/ai-audit';
import type { AdminMessages } from '@/lib/admin-i18n';
import type { AeoProgress, AeoReportSummary } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

import { ThinkingOrb } from '../ThinkingOrb';
import { useAdminI18n } from '../i18n';
import AeoAgentRunModal from './aeo-agent-run-modal';
import AeoReportModal from './aeo-report-modal';

/** Пока фаза одна (`total <= 1`), показываем обещанные 24 параметра, а не «1/1». */
function runningLabel(progress: AeoProgress, t: AdminMessages): string {
  const copy = t.agents.aeo;
  if (progress.total <= 1) return copy.scanning24;
  const phase = copy.phases[progress.phase] ?? progress.phase;
  return copy.scanningPhase(phase, Math.min(progress.done, progress.total), progress.total);
}

const PRIMARY_CTA =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

const SECONDARY_CTA =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

const QUIET_CTA =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

export interface AeoAgentCardProps {
  /**
   * Готовое состояние. `undefined` — карточка сама загрузит последний прогон,
   * `null` — прогонов нет.
   */
  summary?: AeoReportSummary | null;
  /** id агента из сетки: уходит в модалку как якорь аналитики/e2e. */
  agentId?: string;
  className?: string;
}

export default function AeoAgentCard({
  summary: summaryProp,
  agentId = '',
  className,
}: AeoAgentCardProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;

  const [summary, setSummary] = useState<AeoReportSummary | null>(summaryProp ?? null);
  const [runOpen, setRunOpen] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);

  const fetchSummary = useCallback(async (): Promise<AeoReportSummary | null | undefined> => {
    try {
      const response = await fetch('/api/aeo-agent?limit=1', { cache: 'no-store' });
      if (!response.ok) return undefined;
      const payload: unknown = await response.json();
      const reports = (payload as { reports?: unknown }).reports;
      if (!Array.isArray(reports)) return undefined;
      return reports.length > 0 ? (reports[0] as AeoReportSummary) : null;
    } catch {
      // Сеть недоступна — карточка остаётся в состоянии «Не запускался».
      return undefined;
    }
  }, []);

  const refresh = useCallback(async () => {
    const next = await fetchSummary();
    if (next !== undefined) setSummary(next);
  }, [fetchSummary]);

  // Последний прогон: карточка не привязана к сайту, поэтому спрашиваем список.
  useEffect(() => {
    if (summaryProp !== undefined) return;

    let cancelled = false;
    void (async () => {
      const next = await fetchSummary();
      if (!cancelled && next !== undefined) setSummary(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [summaryProp, fetchSummary]);

  const status = summary?.status ?? null;
  const isBusy = status === 'pending' || status === 'running';
  const isFailed = status === 'failed';
  const isCompleted = status === 'completed';
  const bandLabel = summary?.band ? AUDIT_BAND_META[summary.band].label.ru : null;

  const runDefaults =
    summary && summary.siteOrigin
      ? {
          url: `https://${summary.siteOrigin}`,
          clientLabel: summary.clientLabel || undefined,
        }
      : undefined;

  function handleRunSuccess(id: string) {
    setRunOpen(false);
    setReportId(id);
    void refresh();
  }

  function closeReport() {
    setReportId(null);
    void refresh();
  }

  return (
    <article
      className={cn(
        'flex flex-col rounded-[8px] border border-agentos-line bg-agentos-card p-4',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted"
            aria-hidden="true"
          >
            <Bot size={16} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-small font-medium text-agentos-ink">{copy.title}</p>
            <p className="truncate text-meta text-agentos-subtle">
              {summary?.clientLabel || summary?.siteOrigin || '—'}
            </p>
          </div>
        </div>

        <span
          role="status"
          aria-live="polite"
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-meta',
            isBusy && 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink',
            isCompleted && 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
            isFailed && 'border-agentos-downLine bg-agentos-downSoft text-agentos-downText',
            status === null && 'border-agentos-line bg-agentos-bg text-agentos-muted',
          )}
        >
          {isBusy ? (
            <ThinkingOrb state="searching" size={20} label={copy.scanning24} decorative />
          ) : null}
          {isBusy && summary
            ? runningLabel(summary.progress, t)
            : isCompleted
              ? copy.statusDone
              : isFailed
                ? copy.statusFailed
                : copy.statusIdle}
        </span>
      </div>

      <p className="mt-3 line-clamp-2 text-meta text-agentos-muted">{copy.description}</p>

      {isBusy && summary ? (
        <div className="mt-3" aria-hidden="true">
          <div className="h-1.5 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft">
            <div
              className="h-full rounded-full bg-agentos-ink transition-[width] duration-300"
              style={{
                width: `${Math.round(
                  (Math.min(summary.progress.done, summary.progress.total) /
                    Math.max(summary.progress.total, 1)) *
                    100,
                )}%`,
              }}
            />
          </div>
        </div>
      ) : null}

      {isCompleted && summary ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-agentos-line py-2.5">
          <div>
            <dt className="text-meta text-agentos-subtle">Балл</dt>
            <dd className="mt-0.5 font-mono text-small font-medium tabular-nums text-agentos-ink">
              {summary.score ?? '—'}
              <span className="text-meta text-agentos-subtle">/100</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-meta text-agentos-subtle">Оценка</dt>
            <dd className="mt-0.5 truncate text-small text-agentos-muted">{bandLabel ?? '—'}</dd>
          </div>
        </dl>
      ) : null}

      {isFailed && summary?.errorCode ? (
        <p className="mt-3 break-all font-mono text-meta text-agentos-subtle">
          {summary.errorCode}
          {summary.errorMessage ? ` · ${summary.errorMessage}` : ''}
        </p>
      ) : null}

      <div className="mt-auto flex items-center gap-2 pt-3">
        {isCompleted && summary ? (
          <>
            <button type="button" onClick={() => setReportId(summary.id)} className={PRIMARY_CTA}>
              {copy.openReport}
            </button>
            <button type="button" onClick={() => setRunOpen(true)} className={SECONDARY_CTA}>
              <Play size={16} aria-hidden="true" />
              {copy.runShort}
            </button>
          </>
        ) : isBusy ? (
          <button type="button" disabled className={QUIET_CTA}>
            <ThinkingOrb state="searching" size={20} label={copy.scanning24} decorative />
            {copy.scanning}
          </button>
        ) : isFailed ? (
          <button type="button" onClick={() => setRunOpen(true)} className={PRIMARY_CTA}>
            <RefreshCw size={16} aria-hidden="true" />
            {copy.retry}
          </button>
        ) : (
          <button type="button" onClick={() => setRunOpen(true)} className={PRIMARY_CTA}>
            <Play size={16} aria-hidden="true" />
            {copy.launch}
          </button>
        )}
      </div>

      {runOpen ? (
        <AeoAgentRunModal
          isOpen
          agentId={agentId}
          defaultValues={runDefaults}
          onClose={() => setRunOpen(false)}
          onSuccess={handleRunSuccess}
        />
      ) : null}

      {reportId ? (
        <AeoReportModal
          reportId={reportId}
          initialSummary={summary?.id === reportId ? summary : null}
          onRunWithCompetitors={() => {
            setReportId(null);
            setRunOpen(true);
          }}
          onClose={closeReport}
        />
      ) : null}
    </article>
  );
}
