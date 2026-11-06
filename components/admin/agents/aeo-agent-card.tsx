'use client';

/**
 * Карточка AEO-Агента для сетки `/admin/agents`.
 *
 * Одна карточка обслуживает четыре состояния прогона и сама знает, что делать:
 *   • ещё не запускали  → «Запустить аудит» открывает мини-форму (сайт + конкуренты);
 *   • идёт скан         → «Сканируем: Конкуренты 2/3» из `progress`, без таймера;
 *   • готово            → «Открыть отчёт» ведёт на `/admin/agents/aeo/[id]`;
 *   • ошибка            → «Повторить» снова открывает форму.
 *
 * Почему карточка сама ходит в API: у сетки агентов нет понятия «текущий сайт»,
 * а пропихивать AEO-состояние через `AdminDashboard` значило бы менять контракт
 * всех одиннадцати карточек ради одной. `GET /api/aeo-agent?limit=1` отдаёт
 * последний прогон — этого достаточно, чтобы нарисовать статус.
 *
 * Внешний вид повторяет карточки из `agents-panel.tsx` (радиус 8px, `p-4`,
 * футер с `mt-auto`), чтобы новая роль не выглядела чужеродной в сетке.
 */

import { useEffect, useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bot, Loader2, Play, RefreshCw } from 'lucide-react';

import { AUDIT_BAND_META } from '@/data/ai-audit';
import type { AdminMessages } from '@/lib/admin-i18n';
import type { AeoProgress, AeoReportSummary } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';

/** Пока фаза одна (`total <= 1`), показываем обещанные 24 параметра, а не «1/1». */
function runningLabel(progress: AeoProgress, t: AdminMessages): string {
  const copy = t.agents.aeo;
  if (progress.total <= 1) return copy.scanning24;
  const phase = copy.phases[progress.phase] ?? progress.phase;
  return copy.scanningPhase(phase, Math.min(progress.done, progress.total), progress.total);
}

const PRIMARY_CTA =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

const QUIET_CTA =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

const FIELD =
  'h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-small text-agentos-ink placeholder:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';

function splitCompetitors(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 3);
}

export interface AeoAgentCardProps {
  /**
   * Готовое состояние. `undefined` — карточка сама загрузит последний прогон,
   * `null` — прогонов нет (например, в тестах или при отключённом хранилище).
   */
  summary?: AeoReportSummary | null;
  /** Куда ведёт «Открыть отчёт». */
  reportHref?: string;
  /** Внешний обработчик запуска вместо встроенной формы (для тестов). */
  onRun?: () => void;
  className?: string;
}

export default function AeoAgentCard({
  summary: summaryProp,
  reportHref,
  onRun,
  className,
}: AeoAgentCardProps) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;
  const router = useRouter();
  const formId = useId();

  const [summary, setSummary] = useState<AeoReportSummary | null>(summaryProp ?? null);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [competitors, setCompetitors] = useState('');
  const [clientLabel, setClientLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Последний прогон: карточка не привязана к сайту, поэтому спрашиваем список.
  // Ошибку глотаем — статус «Не запускался» честно означает «не знаем/нет».
  useEffect(() => {
    if (summaryProp !== undefined) return;

    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch('/api/aeo-agent?limit=1', { cache: 'no-store' });
        if (!response.ok) return;
        const payload: unknown = await response.json();
        const reports = (payload as { reports?: unknown }).reports;
        if (cancelled || !Array.isArray(reports) || reports.length === 0) return;
        setSummary(reports[0] as AeoReportSummary);
      } catch {
        // Сеть недоступна — карточка остаётся в состоянии «Не запускался».
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [summaryProp]);

  const status = summary?.status ?? null;
  const isBusy = status === 'pending' || status === 'running';
  const isFailed = status === 'failed';
  const isCompleted = status === 'completed';

  const href = reportHref ?? (summary ? `/admin/agents/aeo/${summary.id}` : '/admin/agents');
  const bandLabel = summary?.band ? AUDIT_BAND_META[summary.band].label.ru : null;

  function openForm() {
    setError('');
    setOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (onRun) {
      onRun();
      return;
    }

    const site = url.trim();
    if (!site) {
      setError(t.agents.aeo.urlLabel);
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/aeo-agent/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url: site,
          competitors: splitCompetitors(competitors),
          ...(clientLabel.trim() ? { clientLabel: clientLabel.trim() } : {}),
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | { reportId?: string; error?: string }
        | null;

      // 409 — прогон по сайту уже идёт: это не ошибка, идём в существующий отчёт.
      if ((response.ok || response.status === 409) && payload?.reportId) {
        router.push(`/admin/agents/aeo/${payload.reportId}`);
        return;
      }

      setError(payload?.error || copy.launchFailed);
    } catch {
      setError(copy.launchFailed);
    } finally {
      setSubmitting(false);
    }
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
            <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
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

      {open ? (
        <form onSubmit={handleSubmit} className="mt-3 space-y-2 border-t border-agentos-line pt-3">
          <p className="text-meta text-agentos-subtle">{copy.runTitle}</p>

          <label className="block" htmlFor={`${formId}-url`}>
            <span className="text-meta text-agentos-subtle">{copy.urlLabel}</span>
            <input
              id={`${formId}-url`}
              type="text"
              inputMode="url"
              autoComplete="url"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={copy.urlPlaceholder}
              className={cn(FIELD, 'mt-1')}
            />
          </label>

          <label className="block" htmlFor={`${formId}-competitors`}>
            <span className="text-meta text-agentos-subtle">{copy.competitorsLabel}</span>
            <input
              id={`${formId}-competitors`}
              type="text"
              value={competitors}
              onChange={(event) => setCompetitors(event.target.value)}
              placeholder={copy.competitorsPlaceholder}
              className={cn(FIELD, 'mt-1')}
            />
          </label>

          <label className="block" htmlFor={`${formId}-client`}>
            <span className="text-meta text-agentos-subtle">{copy.clientLabel}</span>
            <input
              id={`${formId}-client`}
              type="text"
              value={clientLabel}
              onChange={(event) => setClientLabel(event.target.value)}
              placeholder={copy.clientPlaceholder}
              className={cn(FIELD, 'mt-1')}
            />
          </label>

          {error ? (
            <p className="break-words text-meta text-agentos-downText" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            <button type="submit" disabled={submitting} className={PRIMARY_CTA}>
              {submitting ? (
                <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Play size={16} aria-hidden="true" />
              )}
              {copy.submit}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={submitting}
              className={QUIET_CTA}
            >
              {copy.cancel}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-auto flex items-center gap-2 pt-3">
        {isCompleted ? (
          <Link href={href} className={PRIMARY_CTA}>
            {copy.openReport}
          </Link>
        ) : isBusy ? (
          <button type="button" disabled className={QUIET_CTA}>
            <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {copy.scanning}
          </button>
        ) : isFailed ? (
          <button type="button" onClick={openForm} disabled={submitting} className={PRIMARY_CTA}>
            <RefreshCw size={16} aria-hidden="true" />
            {copy.retry}
          </button>
        ) : (
          <button type="button" onClick={openForm} disabled={submitting} className={PRIMARY_CTA}>
            <Play size={16} aria-hidden="true" />
            {copy.launch}
          </button>
        )}
      </div>
    </article>
  );
}
