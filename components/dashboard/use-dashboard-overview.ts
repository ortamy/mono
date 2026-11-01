'use client';

import { useCallback, useEffect, useState } from 'react';

import type { DashboardOverview } from '@/lib/dashboard-metrics-types';

/**
 * Клиентская загрузка сводки кабинета.
 *
 * Один хук на SMB-обзор, Mid-обзор и «Результаты»: сессия — HttpOnly-кука,
 * поэтому `credentials: 'same-origin'` и никакого токена в коде. Сервер сам
 * решает, чей это аккаунт; параметров у запроса нет.
 */

export type OverviewState =
  | { status: 'loading' }
  | { status: 'ready'; data: DashboardOverview }
  | { status: 'error' };

function isOverview(value: unknown): value is DashboardOverview {
  if (!value || typeof value !== 'object') return false;
  const overview = value as Partial<DashboardOverview>;
  return (
    typeof overview.dialogs === 'number' &&
    typeof overview.leads === 'number' &&
    typeof overview.bookings === 'number' &&
    typeof overview.approvalsPending === 'number' &&
    Array.isArray(overview.series)
  );
}

export function useDashboardOverview(): {
  state: OverviewState;
  reload: () => void;
} {
  const [state, setState] = useState<OverviewState>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setState({ status: 'loading' });
      try {
        const response = await fetch('/api/dashboard/overview', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          setState({ status: 'error' });
          return;
        }
        const overview =
          payload && typeof payload === 'object' && 'overview' in payload
            ? (payload as { overview: unknown }).overview
            : null;
        setState(isOverview(overview) ? { status: 'ready', data: overview } : { status: 'error' });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({ status: 'error' });
      }
    };

    void load();
    return () => controller.abort();
  }, [nonce]);

  return { state, reload };
}
