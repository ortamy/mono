'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';

import { useLanguage } from '@/components/i18n/language-provider';
import type { AeoClientReport } from '@/lib/admin/aeo/types';

import AeoReportView from './aeo-report';

/**
 * Клиентская страница оплаченного AEO-отчёта.
 *
 * Данные — `GET /api/dashboard/aeo/[id]`, который проверяет владельца по
 * сессии и отдаёт 404 на чужой отчёт. Здесь только состояния и печать:
 * админских табов, Tech Ops и готовых файлов нет.
 */

type Lang = 'ru' | 'en';

interface ReportPayload {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress?: { phase: string; done: number; total: number };
  siteOrigin: string;
  clientLabel: string;
  score: number | null;
  band: AeoClientReport['band'];
  completedAt: string | null;
  clientReport: AeoClientReport | null;
}

type ViewState =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'error' }
  | { kind: 'ready'; report: ReportPayload };

const COPY: Record<Lang, {
  back: string;
  print: string;
  loading: string;
  notFoundTitle: string;
  notFoundText: string;
  errorTitle: string;
  errorText: string;
  pendingTitle: string;
  pendingText: string;
  failedTitle: string;
  failedText: string;
  progress: string;
}> = {
  ru: {
    back: 'В кабинет',
    print: 'Скачать PDF',
    loading: 'Загружаем отчёт…',
    notFoundTitle: 'Отчёт не найден',
    notFoundText: 'Ссылка устарела или отчёт принадлежит другому аккаунту.',
    errorTitle: 'Отчёт не ответил',
    errorText: 'Проверьте соединение и обновите страницу.',
    pendingTitle: 'Отчёт готовится',
    pendingText: 'Как только прогон завершится, отчёт появится здесь. Ссылка придёт на email.',
    failedTitle: 'Прогон не удался',
    failedText: 'Напишите в поддержку — перезапустим вручную.',
    progress: 'Шаг',
  },
  en: {
    back: 'To dashboard',
    print: 'Download PDF',
    loading: 'Loading the report…',
    notFoundTitle: 'Report not found',
    notFoundText: 'The link is out of date or the report belongs to another account.',
    errorTitle: 'The report did not respond',
    errorText: 'Check the connection and refresh the page.',
    pendingTitle: 'The report is being prepared',
    pendingText: 'It will appear here when the run completes. The link is also emailed.',
    failedTitle: 'The run failed',
    failedText: 'Contact support — we will restart it manually.',
    progress: 'Step',
  },
};

export default function AeoReportPage({ id }: { id: string }) {
  const { lang } = useLanguage();
  const reportLang: Lang = lang === 'en' ? 'en' : 'ru';
  const copy = COPY[reportLang];
  const [state, setState] = useState<ViewState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/dashboard/aeo/${encodeURIComponent(id)}/`, {
          signal: controller.signal,
          headers: { accept: 'application/json' },
          cache: 'no-store',
        });

        if (response.status === 401) {
          setState({ kind: 'error' });
          return;
        }
        if (response.status === 404) {
          setState({ kind: 'not-found' });
          return;
        }

        const payload = (await response.json().catch(() => null)) as
          | { ok?: boolean; report?: ReportPayload }
          | null;
        if (!response.ok || !payload?.ok || !payload.report) {
          setState({ kind: 'error' });
          return;
        }

        setState({ kind: 'ready', report: payload.report });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({ kind: 'error' });
      }
    }

    void load();
    return () => controller.abort();
  }, [id]);

  const ready = state.kind === 'ready' ? state.report : null;
  const showPrint = Boolean(ready?.status === 'completed' && ready.clientReport);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          body { background: white !important; }
          #printable-aeo-report { color: black; }
        }
      `}</style>

      <div className="mx-auto w-full max-w-[920px] px-5 py-8 sm:px-8 print:max-w-none print:px-0 print:py-0">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href="/dashboard/agents"
            className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.back}
          </Link>

          {showPrint ? (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <Printer size={15} strokeWidth={1.8} aria-hidden="true" />
              {copy.print}
            </button>
          ) : null}
        </div>

        {state.kind === 'loading' ? (
          <p role="status" aria-live="polite" className="text-small text-agentos-muted">
            {copy.loading}
          </p>
        ) : null}

        {state.kind === 'not-found' ? (
          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-6">
            <h1 className="text-h3 text-agentos-ink">{copy.notFoundTitle}</h1>
            <p className="mt-2 max-w-[520px] text-small text-agentos-muted">{copy.notFoundText}</p>
            <Link
              href="/dashboard/agents"
              className="mt-4 inline-flex h-9 items-center rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85"
            >
              {copy.back}
            </Link>
          </section>
        ) : null}

        {state.kind === 'error' ? (
          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-6">
            <h1 className="text-h3 text-agentos-ink">{copy.errorTitle}</h1>
            <p className="mt-2 max-w-[520px] text-small text-agentos-muted">{copy.errorText}</p>
          </section>
        ) : null}

        {ready && ready.status !== 'completed' ? (
          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-6">
            <h1 className="text-h3 text-agentos-ink">
              {ready.status === 'failed' ? copy.failedTitle : copy.pendingTitle}
            </h1>
            <p className="mt-2 max-w-[520px] text-small text-agentos-muted">
              {ready.status === 'failed' ? copy.failedText : copy.pendingText}
            </p>
            {ready.progress ? (
              <p className="mt-3 font-mono text-meta tabular-nums text-agentos-subtle">
                {copy.progress}: {ready.progress.done}/{ready.progress.total}
              </p>
            ) : null}
          </section>
        ) : null}

        {ready?.status === 'completed' && ready.clientReport ? (
          <AeoReportView
            client={ready.clientReport}
            lang={reportLang}
            siteOrigin={ready.siteOrigin}
          />
        ) : null}
      </div>
    </div>
  );
}
