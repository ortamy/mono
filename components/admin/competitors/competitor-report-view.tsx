'use client';

/**
 * Страница отчёта конкурента.
 *
 * Почему страница, а не модалка: отчёт читают 5–15 минут и копируют из него
 * куски. Здесь нужны deep link, Ctrl+F и место под 12 ходов с цитатами.
 *
 * Поллинг один: детали досье + последний прогон; когда прогон завершён,
 * отдельным запросом тянется полный отчёт. Ошибки сети не рушат экран — копятся
 * в `pollError`, цикл продолжается.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  Archive,
  Check,
  Copy,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  deleteAdminCompetitor,
  fetchAdminCompetitor,
  fetchAdminCompetitorReport,
  runAdminCompetitor,
  updateAdminCompetitor,
  type AdminCompetitorReportResult,
} from '@/lib/admin/client';
import type {
  CompetitorCategory,
  CompetitorDetail,
  CompetitorReport,
  CompetitorTakeaway,
} from '@/lib/competitors/types';
import { COMPETITOR_CATEGORIES } from '@/lib/competitors/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import { ThinkingOrb } from '../ThinkingOrb';
import { CompetitorStatusPill } from './status-pill';
import {
  SECONDARY_CTA,
  formatCompetitorDateTime,
  levelDots,
  shortHost,
} from './ui';

const POLL_INTERVAL_MS = 2_000;

type LoadedReport = Extract<AdminCompetitorReportResult, { ok: true }>;
type CategoryFilter = 'all' | CompetitorCategory;

function isBusy(detail: CompetitorDetail | null): boolean {
  const status = detail?.latest?.status;
  return status === 'pending' || status === 'running';
}

interface MarkdownLabels {
  what: string;
  why: string;
  how: string;
  source: string;
}

function takeawayMarkdown(item: CompetitorTakeaway, labels: MarkdownLabels): string {
  return [
    `### ${item.title}`,
    `**${labels.what}:** ${item.what}`,
    `**${labels.why}:** ${item.why}`,
    `**${labels.how}:** ${item.how}`,
    `> ${item.evidence.quote}`,
    `${labels.source}: ${item.evidence.url}`,
    `impact ${levelDots(item.impact)} · effort ${levelDots(item.effort)} · ${item.confidence}`,
  ].join('\n');
}

export default function CompetitorReportView({ competitorId }: { competitorId: string }) {
  const { lang, t } = useAdminI18n();
  const copy = t.competitors;
  const router = useRouter();

  const [detail, setDetail] = useState<CompetitorDetail | null>(null);
  const [report, setReport] = useState<LoadedReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [launching, setLaunching] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [copied, setCopied] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editSegment, setEditSegment] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      const result = await fetchAdminCompetitor(competitorId);
      if (cancelled) return;

      if (!result.ok) {
        setError(result.error);
        setLoading(false);
        if (result.status === 404) return;
        timer = setTimeout(tick, 3_000);
        return;
      }

      setDetail(result.detail);
      setError('');
      setLoading(false);

      const latest = result.detail.latest;
      if (latest?.status === 'completed') {
        const full = await fetchAdminCompetitorReport(competitorId);
        if (cancelled) return;
        if (full.ok) {
          setReport(full);
          setCategory('all');
          setPollError('');
          return;
        }
        setPollError(full.error);
      }

      if (latest?.status === 'failed') return;

      timer = setTimeout(tick, POLL_INTERVAL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [competitorId, reloadToken]);

  const run = useCallback(async () => {
    setLaunching(true);
    setPollError('');
    try {
      const result = await runAdminCompetitor(competitorId, lang);
      if (result.ok || result.code === 'RUN_IN_PROGRESS') {
        setReport(null);
        // Оптимистичный переход в «В работе»: без него между кликом и первым
        // поллингом на секунду мигает «Отчёт ещё не готов».
        setDetail((previous) => {
          if (!previous) return previous;
          const base: CompetitorDetail['latest'] = previous.latest ?? {
            id: result.runId ?? '',
            competitorId,
            status: 'pending',
            reportLang: lang,
            score: null,
            band: null,
            takeawaysCount: 0,
            progress: { phase: 'fetch', done: 0, total: 2 },
            attempts: 0,
            startedAt: null,
            createdAt: new Date().toISOString(),
            completedAt: null,
            errorCode: null,
            errorMessage: null,
          };
          return {
            ...previous,
            latest: {
              ...base,
              status: 'pending',
              progress: { phase: 'fetch', done: 0, total: 2 },
              startedAt: new Date().toISOString(),
              completedAt: null,
              errorCode: null,
              errorMessage: null,
            },
          };
        });
        setReloadToken((value) => value + 1);
      } else {
        setPollError(result.error);
      }
    } finally {
      setLaunching(false);
    }
  }, [competitorId, lang]);

  const setLifecycle = useCallback(
    async (status: 'active' | 'archived') => {
      const result = await updateAdminCompetitor(competitorId, { status });
      if (result.ok) setReloadToken((value) => value + 1);
      else setPollError(result.error);
    },
    [competitorId],
  );

  const remove = useCallback(async () => {
    if (!window.confirm(copy.deleteConfirm)) return;
    const result = await deleteAdminCompetitor(competitorId);
    if (result.ok) router.push('/admin/competitors/');
    else setPollError(result.error ?? copy.launchFailed);
  }, [competitorId, copy.deleteConfirm, copy.launchFailed, router]);

  const openEdit = useCallback(() => {
    if (!detail) return;
    setEditName(detail.competitor.name);
    setEditSegment(detail.competitor.segment);
    setEditNotes(detail.competitor.notes);
    setEditOpen(true);
  }, [detail]);

  const saveEdit = useCallback(async () => {
    setSaving(true);
    try {
      const result = await updateAdminCompetitor(competitorId, {
        name: editName,
        segment: editSegment,
        notes: editNotes,
      });
      if (result.ok) {
        setEditOpen(false);
        setReloadToken((value) => value + 1);
      } else {
        setPollError(result.error);
      }
    } finally {
      setSaving(false);
    }
  }, [competitorId, editName, editNotes, editSegment]);

  const copyText = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((value) => (value === key ? '' : value)), 2_000);
    } catch {
      // Буфер обмена может быть недоступен (http/старый браузер) — молча.
    }
  }, []);

  const fullReport = report?.report ?? null;
  const filteredTakeaways = useMemo(() => {
    if (!fullReport) return [];
    if (category === 'all') return fullReport.takeaways;
    return fullReport.takeaways.filter((item) => item.category === category);
  }, [category, fullReport]);

  const copyAll = useCallback(() => {
    if (!fullReport || !detail) return;
    const competitor = detail.competitor;
    const parts = [
      `# ${competitor.name || competitor.origin}`,
      competitor.url,
      '',
      `## ${copy.report.summary}`,
      fullReport.summary,
      fullReport.positioning.audience ? `**${copy.report.audience}:** ${fullReport.positioning.audience}` : '',
      fullReport.positioning.theirEdge ? `**${copy.report.theirEdge}:** ${fullReport.positioning.theirEdge}` : '',
      fullReport.positioning.ourAngle ? `**${copy.report.ourAngle}:** ${fullReport.positioning.ourAngle}` : '',
      '',
      `## ${copy.report.takeaways}`,
      ...fullReport.takeaways.map((item) =>
        takeawayMarkdown(item, {
          what: copy.report.what,
          why: copy.report.why,
          how: copy.report.how,
          source: copy.report.source,
        }),
      ),
      '',
      fullReport.doNotCopy.length > 0
        ? `## ${copy.report.doNotCopy}\n${fullReport.doNotCopy
            .map((item) => `- **${item.what}** — ${item.why}`)
            .join('\n')}`
        : '',
      fullReport.limitations.length > 0
        ? `## ${copy.report.limitations}\n${fullReport.limitations.map((item) => `- ${item}`).join('\n')}`
        : '',
    ].filter(Boolean);
    void copyText(parts.join('\n\n'), 'all');
  }, [copy.report, copyText, detail, fullReport]);

  if (loading && !detail) {
    return (
      <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
        <div className="flex items-center gap-2">
          <ThinkingOrb state="searching" size={20} label={copy.loading} decorative />
          <p className="text-small text-agentos-muted">{copy.loading}</p>
        </div>
      </section>
    );
  }

  if (!detail) {
    return (
      <section className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft p-5">
        <h1 className="text-h3 text-agentos-downText">{copy.report.failedTitle}</h1>
        <p className="mt-2 text-small text-agentos-downText">{error || copy.report.failedHint}</p>
        <Link
          href="/admin/competitors/"
          className="mt-3 inline-flex items-center gap-1 text-small text-agentos-ink underline underline-offset-2"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          {copy.report.back}
        </Link>
      </section>
    );
  }

  const competitor = detail.competitor;
  const latest = detail.latest;
  const busy = isBusy(detail);
  const failed = latest?.status === 'failed';
  const archived = competitor.status === 'archived';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/admin/competitors/"
          className="inline-flex items-center gap-1 text-meta text-agentos-muted transition-colors hover:text-agentos-ink"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          {copy.report.back}
        </Link>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button type="button" onClick={openEdit} className={cn(SECONDARY_CTA, 'h-8 px-2.5')}>
            <Pencil size={14} aria-hidden="true" />
            {copy.edit}
          </button>
          <button
            type="button"
            onClick={() => void setLifecycle(archived ? 'active' : 'archived')}
            className={cn(SECONDARY_CTA, 'h-8 px-2.5')}
          >
            <Archive size={14} aria-hidden="true" />
            {archived ? copy.restore : copy.archive}
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            className={cn(SECONDARY_CTA, 'h-8 px-2.5')}
          >
            <Trash2 size={14} aria-hidden="true" />
            {copy.delete}
          </button>
        </div>
      </div>

      <header className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-eyebrow uppercase text-agentos-subtle">{copy.heading}</p>
            <h1 className="mt-1 truncate text-h3 text-agentos-ink">
              {competitor.name || competitor.origin}
            </h1>
            <a
              href={competitor.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-small text-agentos-muted underline-offset-2 hover:underline"
            >
              {competitor.origin}
              <ArrowUpRight size={12} aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CompetitorStatusPill lifecycle={competitor.status} latest={latest} />
            <button
              type="button"
              onClick={() => void run()}
              disabled={launching || busy}
              className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {launching || busy ? (
                <ThinkingOrb state="searching" size={20} label={copy.running} decorative />
              ) : failed ? (
                <RefreshCw size={16} aria-hidden="true" />
              ) : (
                <Play size={16} aria-hidden="true" />
              )}
              {busy ? copy.running : failed ? copy.runAgain : latest ? copy.runAgain : copy.run}
            </button>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-agentos-line pt-3 sm:grid-cols-4">
          <div>
            <dt className="text-meta text-agentos-subtle">{copy.report.aeo}</dt>
            <dd className="mt-0.5 font-mono text-small font-medium tabular-nums text-agentos-ink">
              {latest?.score ?? '—'}
              <span className="text-meta text-agentos-subtle">/100</span>
            </dd>
          </div>
          <div>
            <dt className="text-meta text-agentos-subtle">{copy.ideas}</dt>
            <dd className="mt-0.5 font-mono text-small font-medium tabular-nums text-agentos-ink">
              {latest?.takeawaysCount ?? 0}
            </dd>
          </div>
          <div>
            <dt className="text-meta text-agentos-subtle">{copy.lastRun}</dt>
            <dd className="mt-0.5 text-small text-agentos-ink">
              {formatCompetitorDateTime(latest?.completedAt ?? latest?.createdAt ?? null, lang) ||
                copy.neverRun}
            </dd>
          </div>
          <div>
            <dt className="text-meta text-agentos-subtle">{copy.report.analyzed}</dt>
            <dd className="mt-0.5 text-small text-agentos-ink">
              {latest?.reportLang === 'en' ? 'EN' : 'RU'}
              {report && report.meta.lang !== lang ? ` · ${copy.report.languageNote}` : ''}
            </dd>
          </div>
        </dl>
      </header>

      {editOpen ? (
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-caption font-medium text-agentos-muted">
              {copy.nameLabel}
              <input
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
                maxLength={120}
                className="mt-1.5 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
              />
            </label>
            <label className="text-caption font-medium text-agentos-muted">
              {copy.segmentLabel}
              <input
                value={editSegment}
                onChange={(event) => setEditSegment(event.target.value)}
                maxLength={80}
                className="mt-1.5 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
              />
            </label>
          </div>
          <label className="mt-3 block text-caption font-medium text-agentos-muted">
            {copy.notesLabel}
            <textarea
              value={editNotes}
              onChange={(event) => setEditNotes(event.target.value)}
              maxLength={500}
              rows={2}
              className="mt-1.5 w-full resize-none rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-small text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10"
            />
          </label>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-meta text-agentos-muted hover:bg-agentos-soft"
            >
              {copy.cancel}
            </button>
            <button
              type="button"
              onClick={() => void saveEdit()}
              disabled={saving}
              className="inline-flex h-8 items-center rounded-control bg-agentos-ink px-2.5 text-meta font-medium text-agentos-inverseInk disabled:opacity-60"
            >
              {saving ? copy.analyzing : copy.save}
            </button>
          </div>
        </section>
      ) : null}

      {pollError ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-small text-agentos-downText"
        >
          {pollError}
        </p>
      ) : null}

      {busy ? (
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-h3 text-agentos-ink">{copy.progress.title}</h2>
            <span className="inline-flex items-center gap-1.5 text-small text-agentos-muted">
              <ThinkingOrb state="searching" size={20} label={copy.running} decorative />
              {latest
                ? copy.progress.label(
                    copy.progress.phases[latest.progress.phase] ?? '',
                    Math.min(latest.progress.done, latest.progress.total),
                    latest.progress.total,
                  )
                : copy.analyzing}
            </span>
          </div>
          <div className="mt-4" aria-hidden="true">
            <div className="h-2 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft">
              <div
                className="h-full rounded-full bg-agentos-ink transition-[width] duration-300"
                style={{
                  width: `${
                    latest
                      ? Math.round(
                          (Math.min(latest.progress.done, latest.progress.total) /
                            Math.max(latest.progress.total, 1)) *
                            100,
                        )
                      : 8
                  }%`,
                }}
              />
            </div>
          </div>
          <p className="mt-2 text-meta text-agentos-subtle">{copy.progress.autoRefresh}</p>
        </section>
      ) : null}

      {failed ? (
        <section className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft p-5">
          <h2 className="text-h3 text-agentos-downText">{copy.report.failedTitle}</h2>
          <p className="mt-2 break-all font-mono text-small text-agentos-downText">
            {latest?.errorCode ?? 'internal'}
            {latest?.errorMessage ? ` · ${latest.errorMessage}` : ''}
          </p>
          <p className="mt-2 text-small text-agentos-muted">{copy.report.failedHint}</p>
          <button
            type="button"
            onClick={() => void run()}
            disabled={launching}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk disabled:opacity-60"
          >
            <RefreshCw size={16} aria-hidden="true" />
            {copy.runAgain}
          </button>
        </section>
      ) : null}

      {!busy && !failed && !fullReport ? (
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <p className="text-small text-agentos-muted">{copy.report.notReady}</p>
          <button
            type="button"
            onClick={() => void run()}
            disabled={launching}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-small font-medium text-agentos-inverseInk disabled:opacity-60"
          >
            <Play size={16} aria-hidden="true" />
            {copy.run}
          </button>
        </section>
      ) : null}

      {fullReport ? (
        <>
          <section
            aria-labelledby="competitor-summary"
            className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="competitor-summary" className="text-h3 text-agentos-ink">
                {copy.report.summary}
              </h2>
              <button
                type="button"
                onClick={copyAll}
                className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line px-2.5 text-meta text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink"
              >
                {copied === 'all' ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                {copied === 'all' ? copy.report.copied : copy.report.copyAll}
              </button>
            </div>
            <p className="mt-3 max-w-[820px] whitespace-pre-line text-small leading-[1.7] text-agentos-muted">
              {fullReport.summary}
            </p>

            <dl className="mt-4 grid gap-3 border-t border-agentos-line pt-3 md:grid-cols-3">
              {[
                { label: copy.report.audience, value: fullReport.positioning.audience },
                { label: copy.report.theirEdge, value: fullReport.positioning.theirEdge },
                { label: copy.report.ourAngle, value: fullReport.positioning.ourAngle },
              ]
                .filter((item) => item.value)
                .map((item) => (
                  <div key={item.label}>
                    <dt className="text-meta text-agentos-subtle">{item.label}</dt>
                    <dd className="mt-1 text-small leading-[1.6] text-agentos-ink">
                      {item.value}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>

          <section aria-labelledby="competitor-takeaways">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="competitor-takeaways" className="text-h3 text-agentos-ink">
                  {copy.report.takeaways}
                </h2>
                <p className="mt-1 text-meta text-agentos-subtle">
                  {copy.report.quality(
                    fullReport.takeaways.length,
                    report?.meta.proposed ?? fullReport.takeaways.length,
                  )}
                </p>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label={copy.report.takeaways}>
              <button
                type="button"
                aria-pressed={category === 'all'}
                onClick={() => setCategory('all')}
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-meta transition-colors',
                  category === 'all'
                    ? 'border-agentos-ink/20 bg-agentos-soft font-medium text-agentos-ink'
                    : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft',
                )}
              >
                {copy.report.all}
                <span className="tabular-nums text-agentos-subtle">
                  {fullReport.takeaways.length}
                </span>
              </button>
              {COMPETITOR_CATEGORIES.filter((id) => fullReport.counts[id] > 0).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={category === id}
                  onClick={() => setCategory(id)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-meta transition-colors',
                    category === id
                      ? 'border-agentos-ink/20 bg-agentos-soft font-medium text-agentos-ink'
                      : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft',
                  )}
                >
                  {copy.report.categories[id]}
                  <span className="tabular-nums text-agentos-subtle">
                    {fullReport.counts[id]}
                  </span>
                </button>
              ))}
            </div>

            <ul className="space-y-3">
              {filteredTakeaways.map((item) => (
                <li
                  key={item.id}
                  className="rounded-agentos border border-agentos-line bg-agentos-card p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-eyebrow uppercase text-agentos-subtle">
                        {copy.report.categories[item.category]}
                        <span className="ml-2 normal-case tracking-normal text-agentos-subtle">
                          impact {levelDots(item.impact)} · effort {levelDots(item.effort)} ·{' '}
                          {item.confidence}
                        </span>
                      </p>
                      <h3 className="mt-1 text-small font-semibold text-agentos-ink">
                        {item.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          takeawayMarkdown(item, {
                            what: copy.report.what,
                            why: copy.report.why,
                            how: copy.report.how,
                            source: copy.report.source,
                          }),
                          item.id,
                        )
                      }
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control border border-agentos-line px-2 text-meta text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink"
                    >
                      {copied === item.id ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        <Copy size={13} aria-hidden="true" />
                      )}
                      {copied === item.id ? copy.report.copied : copy.report.copy}
                    </button>
                  </div>

                  <dl className="mt-3 grid gap-3 border-t border-agentos-line pt-3 md:grid-cols-3">
                    <div>
                      <dt className="text-meta text-agentos-subtle">{copy.report.what}</dt>
                      <dd className="mt-0.5 text-small leading-[1.6] text-agentos-muted">
                        {item.what}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-meta text-agentos-subtle">{copy.report.why}</dt>
                      <dd className="mt-0.5 text-small leading-[1.6] text-agentos-muted">
                        {item.why}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-meta text-agentos-subtle">{copy.report.how}</dt>
                      <dd className="mt-0.5 text-small leading-[1.6] text-agentos-muted">
                        {item.how}
                      </dd>
                    </div>
                  </dl>

                  <blockquote className="mt-3 rounded-control border-l-2 border-agentos-line bg-agentos-bg px-3 py-2 text-meta italic text-agentos-muted">
                    «{item.evidence.quote}»
                  </blockquote>
                  <a
                    href={item.evidence.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-meta text-agentos-ink underline underline-offset-2"
                  >
                    {copy.report.source}: {shortHost(item.evidence.url)}
                    <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </section>

          {fullReport.doNotCopy.length > 0 ? (
            <section
              aria-labelledby="competitor-do-not-copy"
              className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
            >
              <h2 id="competitor-do-not-copy" className="text-h3 text-agentos-ink">
                {copy.report.doNotCopy}
              </h2>
              <ul className="mt-3 space-y-2">
                {fullReport.doNotCopy.map((item) => (
                  <li key={`${item.what}-${item.why}`} className="text-small text-agentos-muted">
                    <span className="font-medium text-agentos-ink">{item.what}</span> — {item.why}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {fullReport.limitations.length > 0 ? (
            <section
              aria-labelledby="competitor-limitations"
              className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
            >
              <h2 id="competitor-limitations" className="text-h3 text-agentos-ink">
                {copy.report.limitations}
              </h2>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-small text-agentos-muted">
                {fullReport.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
            <details>
              <summary className="cursor-pointer text-small font-medium text-agentos-ink">
                {copy.report.tech}
              </summary>
              <dl className="mt-3 grid gap-2 text-meta text-agentos-muted sm:grid-cols-2">
                <div>
                  <dt className="text-agentos-subtle">{copy.report.generatedBy}</dt>
                  <dd className="mt-0.5 font-mono text-agentos-ink">
                    {report?.meta.provider || '—'} · {report?.meta.model || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">prompt</dt>
                  <dd className="mt-0.5 font-mono text-agentos-ink">
                    {report?.meta.promptVersion || '—'} · {report?.meta.reportVersion || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">tokens</dt>
                  <dd className="mt-0.5 font-mono text-agentos-ink">
                    {copy.report.tokens(report?.meta.tokensTotal ?? 0)}
                  </dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">cost</dt>
                  <dd className="mt-0.5 font-mono text-agentos-ink">
                    {copy.report.cost((report?.meta.costUsd ?? 0).toFixed(4))}
                  </dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">pages</dt>
                  <dd className="mt-0.5 font-mono text-agentos-ink">
                    {report?.facts?.pages.length ?? 0}
                  </dd>
                </div>
                <div>
                  <dt className="text-agentos-subtle">{copy.report.analyzed}</dt>
                  <dd className="mt-0.5 font-mono text-agentos-ink">
                    {formatCompetitorDateTime(report?.meta.completedAt ?? null, lang) || '—'}
                  </dd>
                </div>
              </dl>
            </details>
            <p className="mt-3 border-t border-agentos-line pt-3 text-meta leading-[1.6] text-agentos-subtle">
              {copy.report.disclaimer}
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}
