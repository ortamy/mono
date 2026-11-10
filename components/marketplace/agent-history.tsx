'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Clock, Network, RefreshCw, X } from 'lucide-react';

import { useLanguage } from '@/components/i18n/language-provider';
import { cn } from '@/lib/utils';

import MarkdownRenderer from './markdown-renderer';
import { agentHistoryCopy, type HistoryLang } from './agent-history-copy';

/**
 * «История прогонов» кабинета.
 *
 * Раньше отчёт жил только в `agent_runs`, куда клиент не имел доступа: прогон
 * списывал кредиты, а результата в интерфейсе не было. Здесь список отдаёт
 * tenant-scoped API (`/api/dashboard/agent-runs`), а текст отчёта показывается
 * как есть — это и есть оплаченный результат.
 *
 * Список намеренно простой: дата, агент, статус и текст. Красивый Markdown-
 * рендер — следующий шаг; `<pre>` не теряет таблицы и заголовки отчёта.
 */

interface HistoryRun {
  id: string;
  agentId: string;
  agentName: string;
  agentSlug: string | null;
  status: 'running' | 'success' | 'failed' | 'timeout';
  createdAt: string;
  outputText: string;
  error: string | null;
  credits: number | null;
}

type LoadStatus = 'loading' | 'ready' | 'error';

function formatDate(iso: string, lang: HistoryLang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ru-RU', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function statusClasses(status: HistoryRun['status']): string {
  if (status === 'failed') return 'border-agentos-down/40 bg-agentos-down/5 text-agentos-down';
  if (status === 'timeout') return 'border-agentos-warn/40 bg-agentos-warn/5 text-agentos-warn';
  if (status === 'running') return 'border-agentos-line bg-agentos-bg text-agentos-muted';
  return 'border-agentos-up/40 bg-agentos-up/5 text-agentos-up';
}

export default function AgentHistoryPage() {
  const { lang } = useLanguage();
  const locale: HistoryLang = lang === 'en' ? 'en' : 'ru';
  const copy = agentHistoryCopy(locale);

  const [runs, setRuns] = useState<HistoryRun[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setStatus('loading');
      try {
        const response = await fetch('/api/dashboard/agent-runs/?limit=20', {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        });
        if (response.status === 401) {
          setStatus('error');
          return;
        }
        const payload = (await response.json()) as { ok?: boolean; runs?: HistoryRun[] };
        if (!response.ok || !payload.ok || !Array.isArray(payload.runs)) {
          setStatus('error');
          return;
        }
        setRuns(payload.runs);
        setStatus('ready');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      }
    }

    load();
    return () => controller.abort();
  }, [reloadKey]);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto w-full max-w-[900px] px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.back}
          </Link>
          <Link
            href="/dashboard/agents"
            className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <Network size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.agents}
          </Link>
        </div>

        <header className="mt-6">
          <h1 className="text-h2 text-agentos-ink">{copy.title}</h1>
          <p className="mt-3 max-w-[620px] text-body text-agentos-muted">{copy.lead}</p>
        </header>

        <div className="mt-8">
          {status === 'loading' ? (
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-small text-agentos-muted">
              <Clock size={15} strokeWidth={1.7} aria-hidden="true" />
              {copy.loading}
            </p>
          ) : null}

          {status === 'error' ? (
            <div role="alert" className="rounded-agentos border border-agentos-line bg-agentos-card p-6">
              <h2 className="text-h3 text-agentos-ink">{copy.errorTitle}</h2>
              <p className="mt-2 max-w-[520px] text-small text-agentos-muted">{copy.errorText}</p>
              <button
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
                className="mt-4 inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <RefreshCw size={14} strokeWidth={1.8} aria-hidden="true" />
                {copy.retry}
              </button>
            </div>
          ) : null}

          {status === 'ready' && runs.length === 0 ? (
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center">
              <h2 className="text-h3 text-agentos-ink">{copy.emptyTitle}</h2>
              <p className="mx-auto mt-2 max-w-[460px] text-small text-agentos-muted">{copy.emptyText}</p>
              <Link
                href="/dashboard/agents"
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                {copy.emptyCta}
              </Link>
            </div>
          ) : null}

          {status === 'ready' && runs.length > 0 ? (
            <ul className="space-y-4">
              {runs.map((run) => {
                const text = run.outputText.trim();
                return (
                  <li
                    key={run.id}
                    className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-h3 text-agentos-ink">{run.agentName}</h2>
                        <p className="mt-0.5 text-meta text-agentos-subtle">
                          {formatDate(run.createdAt, locale)}
                          {run.agentSlug ? ` · ${run.agentSlug}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {typeof run.credits === 'number' && run.credits > 0 ? (
                          <span className="text-meta tabular-nums text-agentos-subtle">
                            {copy.credits(run.credits)}
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-meta',
                            statusClasses(run.status),
                          )}
                        >
                          {run.status === 'success' ? (
                            <Check size={11} strokeWidth={2.2} aria-hidden="true" />
                          ) : run.status === 'running' ? (
                            <Clock size={11} strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <X size={11} strokeWidth={2.2} aria-hidden="true" />
                          )}
                          {copy.status[run.status]}
                        </span>
                      </div>
                    </div>

                    {run.status !== 'success' && run.error ? (
                      <p role="alert" className="mt-3 rounded-control border border-agentos-down/40 bg-agentos-down/5 px-3 py-2 text-small text-agentos-down">
                        {copy.errorLabel}: {run.error}
                      </p>
                    ) : null}

                    {text ? (
                      <MarkdownRenderer
                        content={text}
                        lang={locale}
                        label={copy.report}
                        className="mt-3"
                        maxHeightClass="max-h-[60vh]"
                      />
                    ) : (
                      <div className="mt-3 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5">
                        <p className="text-meta font-medium text-agentos-muted">{copy.report}</p>
                        <p className="mt-1 text-small text-agentos-muted">{copy.noText}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
