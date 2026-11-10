'use client';

import { useCallback, useEffect, useState } from 'react';

import type { AeoReportSummary } from '@/lib/admin/aeo/types';

/**
 * Саммари AEO-Агента для карточки: последний прогон и число завершённых аудитов.
 *
 * Зачем хук, а не fetch внутри карточки. Состоянием AEO теперь владеет панель:
 * она открывает форму запуска и модалку отчёта, а карточка их только рисует.
 * Один источник правды — один запрос на сетку вместо «карточка знает своё,
 * панель своё».
 *
 * Поллинг включается, только пока он нужен: во время открытой формы или
 * отчёта статус приходит из их собственных запросов, и второй опрос списка
 * (лимит 60 запросов в минуту) был бы лишним. Пять секунд — компромисс: аудит
 * идёт минуты, а карточка не должна показывать вчерашний статус после закрытия
 * модалки.
 */

/** Пока идёт аудит, карточка обновляет статус раз в пять секунд. */
export const AEO_SUMMARY_POLL_MS = 5_000;

interface AeoSummaryPayload {
  reports?: unknown;
  total?: unknown;
}

export interface AeoAgentSummaryState {
  /** Последний прогон: `null` — отчётов нет. */
  summary: AeoReportSummary | null;
  /** Завершённые аудиты для метрики «Отчётов: N»; `null` — счётчик ещё грузится. */
  totalReports: number | null;
}

async function fetchAeoSummaryPayload(): Promise<AeoSummaryPayload | null> {
  try {
    const response = await fetch('/api/aeo-agent?limit=1', { cache: 'no-store' });
    if (!response.ok) return null;
    return (await response.json()) as AeoSummaryPayload;
  } catch {
    // Сеть недоступна — карточка остаётся в прежнем состоянии, а не мигает
    // «0 отчётов»: ноль был бы утверждением, которого мы не проверяли.
    return null;
  }
}

export function useAeoAgentSummary({
  enabled,
  poll,
}: {
  /** Панель активна: закрытая вкладка не опрашивает AEO-отчёты. */
  enabled: boolean;
  /** Поллинг разрешён: открытые форма и отчёт опрашивают статус сами. */
  poll: boolean;
}): AeoAgentSummaryState {
  const [summary, setSummary] = useState<AeoReportSummary | null>(null);
  const [totalReports, setTotalReports] = useState<number | null>(null);

  const apply = useCallback((payload: AeoSummaryPayload) => {
    const reports = Array.isArray(payload.reports)
      ? (payload.reports as AeoReportSummary[])
      : [];
    setSummary(reports[0] ?? null);
    if (typeof payload.total === 'number') setTotalReports(payload.total);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      const payload = await fetchAeoSummaryPayload();
      if (cancelled) return;
      if (payload) apply(payload);
      if (poll) timer = setTimeout(tick, AEO_SUMMARY_POLL_MS);
    }

    void tick();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, poll, apply]);

  return { summary, totalReports };
}
