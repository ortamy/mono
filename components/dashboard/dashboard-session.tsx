'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { AuthSnapshot } from '@/lib/accounts/browser';

/**
 * Снимок аккаунта, который AuthGate уже загрузил до рендера кабинета.
 *
 * Зачем контекст: кабинет выбирает между SMB- и enterprise-веткой по
 * `account.plan`. Если DashboardShell стартует с `snapshot = null`, первый
 * рендер уходит в SMB (тариф по умолчанию — `free`), а после ответа
 * `/api/account/me` перерисовывается в Enterprise. Это и была вспышка чужого
 * интерфейса. AuthGate проверяет сессию раньше детей, поэтому его снимок —
 * единственный источник тарифа на первом же рендере кабинета.
 *
 * `null` — снимка нет (кабинет смонтирован без AuthGate); в этом случае
 * DashboardShell показывает скелетон и запрашивает снимок сам.
 */
const DashboardSessionContext = createContext<AuthSnapshot | null>(null);

export function DashboardSessionProvider({
  snapshot,
  children,
}: {
  snapshot: AuthSnapshot;
  children: ReactNode;
}) {
  return <DashboardSessionContext.Provider value={snapshot}>{children}</DashboardSessionContext.Provider>;
}

export function useDashboardSession(): AuthSnapshot | null {
  return useContext(DashboardSessionContext);
}
