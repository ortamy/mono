'use client';

/**
 * Поллинг отчёта AEO-Агента: один источник правды для страницы и модалки.
 *
 * Раньше логика жила внутри `report-view.tsx` и была привязана к странице.
 * Теперь её используют два места (deep-link страница и Dialog на сетке), и
 * дублировать «2 секунды, стоп на completed/failed, отмена на unmount» нельзя:
 * любая правка ритма разъедется между поверхностями.
 *
 * Контракт: `report` появляется только когда пришёл полный `completed`-ответ с
 * `clientReport` и `techReport`; `summary` доступен сразу и обновляется на каждом
 * тике (по нему рисуется прогресс и заголовок). Ошибки сети не рушат экран —
 * копятся в `pollError`, поллинг продолжается.
 */

import { useEffect, useState } from 'react';

import type {
  AeoClientReport,
  AeoFinops,
  AeoProgress,
  AeoReport,
  AeoReportProfileId,
  AeoReportStatus,
  AeoReportSummary,
  AeoTechnicalReport,
} from '@/lib/admin/aeo/types';

export const AEO_POLL_INTERVAL_MS = 2_000;

const EMPTY_FINOPS: AeoFinops = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  costUsd: 0,
  steps: [],
};

interface StatusPayload {
  ok: boolean;
  reportId: string;
  status: AeoReportStatus;
  progress: AeoProgress;
  siteOrigin: string;
  clientLabel: string;
  accountId?: string | null;
  orderId?: string | null;
  notifiedAt?: string | null;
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
  /** Лицо отчёта; старый ответ API поля не содержит — считаем AEO. */
  profile?: AeoReportProfileId;
  rubricVersion?: string;
}

function summaryFromPayload(
  payload: StatusPayload,
  previous: AeoReportSummary | null,
): AeoReportSummary {
  return {
    id: payload.reportId,
    siteOrigin: payload.siteOrigin,
    clientLabel: payload.clientLabel,
    accountId: payload.accountId ?? null,
    orderId: payload.orderId ?? null,
    profile: payload.profile ?? 'aeo',
    status: payload.status,
    score: payload.score,
    band: payload.band,
    progress: payload.progress,
    attempts: previous?.attempts ?? 0,
    startedAt: previous?.startedAt ?? null,
    createdAt: payload.createdAt,
    completedAt: payload.completedAt,
    errorCode: payload.errorCode,
    errorMessage: payload.errorMessage,
  };
}

function reportFromPayload(
  payload: StatusPayload,
  base: AeoReportSummary | null,
): AeoReport {
  return {
    id: payload.reportId,
    siteUrl: payload.siteOrigin,
    siteOrigin: payload.siteOrigin,
    clientLabel: payload.clientLabel,
    accountId: payload.accountId ?? null,
    orderId: payload.orderId ?? null,
    notifiedAt: payload.notifiedAt ?? null,
    status: 'completed',
    score: payload.score,
    band: payload.band,
    rubricVersion: payload.rubricVersion ?? 'aeo-readiness-v1',
    reportVersion: payload.reportVersion ?? 'aeo-report-v1',
    profile: payload.profile ?? 'aeo',
    competitorUrls: [],
    clientReport: payload.clientReport,
    techReport: payload.techReport,
    finops: payload.finops ?? EMPTY_FINOPS,
    progress: payload.progress,
    tokensTotal: payload.tokensTotal ?? 0,
    costUsd: payload.costUsd ?? 0,
    attempts: base?.attempts ?? 0,
    errorCode: null,
    errorMessage: null,
    createdBy: '',
    createdAt: payload.createdAt,
    startedAt: base?.startedAt ?? null,
    completedAt: payload.completedAt,
  };
}

export interface UseAeoReportOptions {
  /** Готовый отчёт, если сервер уже увидел `completed` (страница отдаёт сразу). */
  initialReport?: AeoReport | null;
  /** Снимок с карточки: заголовок и балл видны до первого запроса. */
  initialSummary?: AeoReportSummary | null;
}

export interface AeoReportState {
  report: AeoReport | null;
  summary: AeoReportSummary | null;
  pollError: string;
}

export function useAeoReport(
  reportId: string,
  options: UseAeoReportOptions = {},
): AeoReportState {
  const { initialReport = null, initialSummary = null } = options;

  const [report, setReport] = useState<AeoReport | null>(initialReport);
  const [summary, setSummary] = useState<AeoReportSummary | null>(initialSummary);
  const [pollError, setPollError] = useState('');

  const terminal = report !== null || summary?.status === 'failed';

  useEffect(() => {
    if (terminal) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      try {
        const response = await fetch(`/api/aeo-agent/${reportId}`, { cache: 'no-store' });
        const payload = (await response.json().catch(() => null)) as StatusPayload | null;

        if (cancelled) return;

        if (response.status === 404) {
          setPollError('Отчёт не найден');
          return;
        }

        if (!response.ok || !payload) {
          setPollError('Не удалось обновить статус. Пробуем ещё раз…');
        } else {
          setPollError('');
          setSummary((previous) => summaryFromPayload(payload, previous));

          if (payload.status === 'failed') return;

          if (payload.status === 'completed' && payload.clientReport && payload.techReport) {
            setReport(reportFromPayload(payload, summary));
            return;
          }
        }
      } catch {
        if (!cancelled) setPollError('Сеть недоступна. Пробуем ещё раз…');
      }

      if (!cancelled) timer = setTimeout(tick, AEO_POLL_INTERVAL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // `summary` намеренно не в зависимостях: тик меняет его и перезапускал бы
    // таймер. Решение о остановке принимается по `terminal`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId, terminal]);

  return { report, summary, pollError };
}
