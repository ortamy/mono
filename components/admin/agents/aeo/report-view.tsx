'use client';

/**
 * Клиентская обёртка страницы отчёта: поллинг и переключение состояний.
 *
 * Сервер уже отдал первый снимок (`initial`), поэтому:
 *   • `completed` — дашборд рендерится сразу, без сети и мигания;
 *   • `pending`/`running` — показываем прогресс и опрашиваем
 *     `GET /api/aeo-agent/[id]` раз в 2 секунды;
 *   • `failed` — ошибка и возврат к агентам, без бессмысленного поллинга.
 *
 * Поллинг останавливается по `completed`/`failed` и на размонтировании. Форма
 * ответа — та же, что отдаёт роут; `AeoReport` собираем адаптером, чтобы дашборд
 * не знал про транспорт.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';

import type { AdminMessages } from '@/lib/admin-i18n';
import type {
  AeoClientReport,
  AeoFinops,
  AeoProgress,
  AeoReport,
  AeoReportStatus,
  AeoReportSummary,
  AeoTechnicalReport,
} from '@/lib/admin/aeo/types';

import { useAdminI18n } from '../../i18n';
import AeoAgentDashboard from '../aeo-agent-dashboard';

const EMPTY_FINOPS: AeoFinops = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  costUsd: 0,
  steps: [],
};

const POLL_INTERVAL_MS = 2_000;

interface StatusPayload {
  ok: boolean;
  reportId: string;
  status: AeoReportStatus;
  progress: AeoProgress;
  siteOrigin: string;
  clientLabel: string;
  score: number | null;
  band: AeoReport['band'];
  createdAt: string;
  completedAt: string | null;
  errorCode: AeoReport['errorCode'];
  errorMessage: string | null;
  clientReport: AeoClientReport | null;
  techReport: AeoTechnicalReport | null;
  finops: AeoFinops | null;
  tokensTotal?: number;
  costUsd?: number;
  reportVersion?: string;
  rubricVersion?: string;
}

function percent(progress: AeoProgress): number {
  return Math.round(
    (Math.min(progress.done, progress.total) / Math.max(progress.total, 1)) * 100,
  );
}

function phaseLabel(t: AdminMessages, progress: AeoProgress): string {
  const copy = t.agents.aeo;
  if (progress.total <= 1) return copy.scanning24;
  const phase = copy.phases[progress.phase] ?? progress.phase;
  return copy.scanningPhase(phase, Math.min(progress.done, progress.total), progress.total);
}

export interface AeoReportViewProps {
  reportId: string;
  /** Готовый отчёт, если сервер уже увидел `completed`. */
  initial: AeoReport | null;
  initialSummary: AeoReportSummary;
}

export default function AeoReportView({ reportId, initial, initialSummary }: AeoReportViewProps) {
  const { t } = useAdminI18n();
  const [report, setReport] = useState<AeoReport | null>(initial);
  const [summary, setSummary] = useState<AeoReportSummary>(initialSummary);
  const [pollError, setPollError] = useState('');

  useEffect(() => {
    if (report) return;
    if (summary.status === 'failed') return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      try {
        const response = await fetch(`/api/aeo-agent/${reportId}`, { cache: 'no-store' });
        const payload = (await response.json().catch(() => null)) as StatusPayload | null;

        if (cancelled) return;

        if (!response.ok || !payload) {
          setPollError('Не удалось обновить статус. Пробуем ещё раз…');
        } else {
          setPollError('');
          setSummary((previous) => ({
            ...previous,
            status: payload.status,
            progress: payload.progress,
            score: payload.score,
            band: payload.band,
            errorCode: payload.errorCode,
            errorMessage: payload.errorMessage,
            completedAt: payload.completedAt,
          }));

          if (payload.status === 'failed') return;

          if (payload.status === 'completed' && payload.clientReport && payload.techReport) {
            setReport({
              id: reportId,
              siteUrl: initialSummary.siteOrigin,
              siteOrigin: payload.siteOrigin,
              clientLabel: payload.clientLabel,
              status: 'completed',
              score: payload.score,
              band: payload.band,
              rubricVersion: payload.rubricVersion ?? 'aeo-readiness-v1',
              reportVersion: payload.reportVersion ?? 'aeo-report-v1',
              competitorUrls: [],
              clientReport: payload.clientReport,
              techReport: payload.techReport,
              finops: payload.finops ?? EMPTY_FINOPS,
              progress: payload.progress,
              tokensTotal: payload.tokensTotal ?? 0,
              costUsd: payload.costUsd ?? 0,
              attempts: initialSummary.attempts,
              errorCode: null,
              errorMessage: null,
              createdBy: '',
              createdAt: payload.createdAt,
              startedAt: initialSummary.startedAt,
              completedAt: payload.completedAt,
            });
            return;
          }
        }
      } catch {
        if (!cancelled) setPollError('Сеть недоступна. Пробуем ещё раз…');
      }

      if (!cancelled) timer = setTimeout(tick, POLL_INTERVAL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [report, reportId, initialSummary, summary.status]);

  const backLink = (
    <Link
      href="/admin/agents"
      className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-small text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      {t.agents.aeo.back}
    </Link>
  );

  return (
    <div className="space-y-4">
      {backLink}

      {report ? (
        <AeoAgentDashboard report={report} />
      ) : summary.status === 'failed' ? (
        <section
          className="rounded-agentos border border-agentos-downLine bg-agentos-downSoft p-5"
          aria-labelledby="aeo-failed-title"
        >
          <h1 id="aeo-failed-title" className="text-h3 text-agentos-downText">
            Аудит не удался
          </h1>
          <p className="mt-2 break-all font-mono text-small text-agentos-downText">
            {summary.errorCode ?? 'internal'}
            {summary.errorMessage ? ` · ${summary.errorMessage}` : ''}
          </p>
          <p className="mt-2 text-small text-agentos-muted">
            Сайт не прочитан или прогон прервался. Проверьте адрес и запустите аудит снова из
            карточки.
          </p>
        </section>
      ) : (
        <section
          className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
          aria-labelledby="aeo-progress-title"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 id="aeo-progress-title" className="text-h3 text-agentos-ink">
              {summary.clientLabel || summary.siteOrigin}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-small text-agentos-muted">
              <Loader2
                size={16}
                className="animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {phaseLabel(t, summary.progress)}
            </span>
          </div>

          <div className="mt-4" aria-hidden="true">
            <div className="h-2 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft">
              <div
                className="h-full rounded-full bg-agentos-ink transition-[width] duration-300"
                style={{ width: `${percent(summary.progress)}%` }}
              />
            </div>
          </div>

          <p className="mt-2 text-meta text-agentos-subtle">
            {summary.progress.done} из {summary.progress.total} · страница обновится сама
          </p>

          {pollError ? (
            <p className="mt-2 text-meta text-agentos-downText" role="status" aria-live="polite">
              {pollError}
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
}
