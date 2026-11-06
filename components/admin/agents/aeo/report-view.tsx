'use client';

/**
 * Клиентская обёртка страницы отчёта `/admin/agents/aeo/[id]`.
 *
 * Сервер отдаёт первый снимок, поэтому готовый отчёт рендерится сразу. Всё
 * остальное — поллинг и состояния — живёт в `useAeoReport`, общем с модалкой
 * отчёта: страница и Dialog не должны расходиться в ритме опроса и текстах.
 *
 * Страница остаётся каноническим адресом: прямые ссылки, refresh, deep link из
 * письма. Модалка на сетке — быстрый путь без смены URL.
 */

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import type { AeoReport, AeoReportSummary } from '@/lib/admin/aeo/types';

import { useAdminI18n } from '../../i18n';
import AeoAgentDashboard from '../aeo-agent-dashboard';
import { AeoReportFailure, AeoReportLoading, AeoReportProgress } from './report-status';
import { useAeoReport } from './use-aeo-report';

export interface AeoReportViewProps {
  reportId: string;
  /** Готовый отчёт, если сервер уже увидел `completed`. */
  initial: AeoReport | null;
  initialSummary: AeoReportSummary;
}

export default function AeoReportView({ reportId, initial, initialSummary }: AeoReportViewProps) {
  const { t } = useAdminI18n();
  const { report, summary, pollError } = useAeoReport(reportId, {
    initialReport: initial,
    initialSummary,
  });

  return (
    <div className="space-y-4">
      <Link
        href="/admin/agents"
        className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-small text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {t.agents.aeo.back}
      </Link>

      {report ? (
        <AeoAgentDashboard report={report} />
      ) : summary?.status === 'failed' ? (
        <AeoReportFailure summary={summary} as="h1" />
      ) : summary ? (
        <AeoReportProgress summary={summary} pollError={pollError} as="h1" />
      ) : (
        <AeoReportLoading as="h1" />
      )}
    </div>
  );
}
