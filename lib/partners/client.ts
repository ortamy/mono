'use client';

import { publicPath } from '@/lib/site';
import type { Partner, PartnerDashboardData } from './types';

/**
 * Клиентский слой партнёрской программы: только вызовы /api/partners/*.
 *
 * Ни паролей, ни хешей в бандле нет: проверка кредов и подпись сессии — на
 * сервере. Кука `mono_partner` HttpOnly, fetch отправляет её сам при
 * same-origin, поэтому здесь нет ни токенов, ни Authorization-заголовков.
 *
 * `publicPath` добавляет basePath: при деплое в подкаталог голый `/api/...`
 * ушёл бы мимо сборки. На статической витрине API нет — это состояние
 * возвращается как `unavailable`, а не как «неверный пароль».
 */

const API_BASE = publicPath('/api/partners');

type RequestResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'offline' }
  | { kind: 'error'; status: number; error: string };

async function request<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<RequestResult<T>> {
  let response: Response;

  try {
    // trailingSlash: true — роут живёт с завершающим слэшем. Без него fetch
    // получает 308 и повторяет запрос лишним round-trip.
    const url = `${API_BASE}${path.replace(/\/+$/, '')}/`;

    response = await fetch(url, {
      method,
      headers: method === 'POST' ? { 'content-type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      cache: 'no-store',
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

const OFFLINE_MESSAGE =
  'API партнёрской программы доступен только на серверной версии сайта. Откройте mono-79im.onrender.com или запустите npm run dev.';

export interface PartnerAuthResult {
  ok: boolean;
  partner?: Partner;
  error?: string;
  /** true — серверных роутов нет (статическая сборка), а не неверные данные. */
  unavailable?: boolean;
}

export async function registerPartnerAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<PartnerAuthResult> {
  const result = await request<{ ok: true; partner: Partner }>('/register', 'POST', input);

  if (result.kind === 'offline') return { ok: false, unavailable: true, error: OFFLINE_MESSAGE };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true, partner: result.data.partner };
}

export async function loginPartnerAccount(input: {
  email: string;
  password: string;
}): Promise<PartnerAuthResult> {
  const result = await request<{ ok: true; partner: Partner }>('/login', 'POST', input);

  if (result.kind === 'offline') return { ok: false, unavailable: true, error: OFFLINE_MESSAGE };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true, partner: result.data.partner };
}

export async function logoutPartnerAccount(): Promise<void> {
  await request('/logout', 'POST');
}

export type PartnerDashboardResult =
  | { ok: true; data: PartnerDashboardData }
  | { ok: false; error: string; status?: number; unauthorized?: boolean; unavailable?: boolean };

/** Кабинет: партнёр, статистика, ссылка и списки одним запросом. */
export async function fetchPartnerDashboard(): Promise<PartnerDashboardResult> {
  const result = await request<{ ok: true; data: PartnerDashboardData }>('/me', 'GET');

  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: OFFLINE_MESSAGE };
  }
  if (result.kind === 'error') {
    return {
      ok: false,
      status: result.status,
      unauthorized: result.status === 401,
      error: result.error,
    };
  }
  return { ok: true, data: result.data.data };
}
