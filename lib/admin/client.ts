'use client';

import { publicPath } from '@/lib/site';
import type { Account } from '@/lib/accounts/types';
import type { AdminMetrics } from './metrics-types';
import type { AdminPartnersSnapshot } from '@/lib/partners/types';
import type { AdminOverview, PaidPlan, PaymentMethod } from './types';

/**
 * Клиентский слой админки: только вызовы /api/admin/*.
 *
 * Никаких логинов и паролей в бандле нет. Проверка кредов и подпись куки —
 * на сервере; здесь мы лишь показываем результат и читаем обзор.
 *
 * `publicPath` добавляет basePath: на GitHub Pages сайт живёт в /mono, и
 * голый `/api/...` ушёл бы мимо сборки. В статическом экспорте сами роуты не
 * публикуются — `available: false` честно сообщает об этом интерфейсу.
 */

const API_BASE = publicPath('/api/admin');

export interface AdminSessionState {
  /** Есть ли на этом хосте серверный API админки. */
  available: boolean;
  authenticated: boolean;
  /** Заданы ли ADMIN_LOGIN/ADMIN_PASSWORD на сервере. */
  configured: boolean;
  login?: string;
}

export interface AdminLoginResult {
  ok: boolean;
  error?: string;
  /** true — API админки недоступен (статическая сборка или сервер упал). */
  unavailable?: boolean;
}

export type AdminOverviewResult =
  | { ok: true; overview: AdminOverview }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

type PostResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'offline' }
  | { kind: 'error'; status: number; error: string };

async function post<T>(path: string, body?: unknown): Promise<PostResult<T>> {
  let response: Response;

  try {
    // trailingSlash: true — все роуты Next живут с завершающим слэшем. Без него
    // fetch получает 308 и повторяет POST, тратя лишний round-trip.
    const url = `${API_BASE}${path.replace(/\/+$/, '')}/`;

    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      cache: 'no-store',
      // Кука admin_token HttpOnly; fetch отправляет её при same-origin.
      credentials: 'same-origin',
    });
  } catch {
    return { kind: 'offline' };
  }

  // 404/405/501 — статический хостинг без API. Это не ошибка ввода.
  if (response.status === 404 || response.status === 405 || response.status === 501) {
    return { kind: 'offline' };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { kind: 'offline' };
  }

  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    return { kind: 'error', status: response.status, error: payload.error || 'Не удалось выполнить запрос' };
  }
  return { kind: 'ok', data: payload as T };
}

/** Есть ли живая сессия администратора. Не бросает: сеть/статика — не исключение. */
export async function adminSession(): Promise<AdminSessionState> {
  const result = await post<{ authenticated: boolean; configured: boolean; login?: string }>('/session');

  if (result.kind !== 'ok') {
    return { available: false, authenticated: false, configured: false };
  }

  return {
    available: true,
    authenticated: Boolean(result.data.authenticated),
    configured: Boolean(result.data.configured),
    login: result.data.login,
  };
}

/** Вход: сервер сам сверяет env и ставит HttpOnly-куку. */
export async function adminLogin(login: string, password: string): Promise<AdminLoginResult> {
  const result = await post<{ ok: true }>('/login', { login, password });

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error:
        'API админки недоступен. На статической сборке (GitHub Pages) серверных роутов нет — откройте сайт на Render или запустите npm run dev.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

export async function adminLogout(): Promise<void> {
  await post('/logout');
}

/** Текущий срез клиентов и аналитики. */
export async function fetchAdminOverview(): Promise<AdminOverviewResult> {
  const result = await post<{ ok: true; overview: AdminOverview }>('/overview');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, overview: result.data.overview };
}

export type AdminMetricsResult =
  | { ok: true; metrics: AdminMetrics }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Агрегированные метрики для /admin и /admin/analytics. */
export async function fetchAdminMetrics(): Promise<AdminMetricsResult> {
  const result = await post<{ ok: true; metrics: AdminMetrics }>('/metrics');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API метрик недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, metrics: result.data.metrics };
}

export interface ActivatePlanInput {
  accountId: string;
  plan: PaidPlan;
  amount: number;
  paidAt: string;
  method: PaymentMethod;
  note?: string;
}

export interface ActivatePlanResult {
  ok: boolean;
  error?: string;
  account?: Account;
  telegram?: { ok: boolean; error?: string };
}

/**
 * Активация тарифа. Сервер сам проверяет админ-сессию, пишет платёж и audit
 * log; клиент только показывает результат. Ошибка Telegram не отменяет
 * активацию — она возвращается отдельным флагом.
 */
export async function activatePlan(input: ActivatePlanInput): Promise<ActivatePlanResult> {
  const result = await post<{
    ok: true;
    account: Account;
    telegram: { ok: boolean; error?: string };
  }>('/accounts/plan', input);

  if (result.kind === 'offline') {
    return { ok: false, error: 'API админки недоступен. Откройте серверную версию сайта.' };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true, account: result.data.account, telegram: result.data.telegram };
}

/* -------------------------------------------------------------------------- */
/* Партнёры                                                                   */
/* -------------------------------------------------------------------------- */

export type AdminPartnersResult =
  | { ok: true; snapshot: AdminPartnersSnapshot }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Таблица партнёров и задолженность. Отдельный запрос — не часть overview. */
export async function fetchAdminPartners(): Promise<AdminPartnersResult> {
  const result = await post<{ ok: true; snapshot: AdminPartnersSnapshot }>('/partners');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, snapshot: result.data.snapshot };
}

export interface PartnerPayoutResult {
  ok: boolean;
  error?: string;
  /** Сколько было выплачено этим действием. */
  paid?: number;
  snapshot?: AdminPartnersSnapshot;
  unavailable?: boolean;
}

/** «Отметить как выплачено»: обнуляет задолженность партнёра. */
export async function payoutPartner(partnerId: string): Promise<PartnerPayoutResult> {
  const result = await post<{ ok: true; paid: number; snapshot: AdminPartnersSnapshot }>(
    '/partners/payout',
    { partnerId },
  );

  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию сайта.' };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true, paid: result.data.paid, snapshot: result.data.snapshot };
}
