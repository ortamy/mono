'use client';

import { publicPath } from '@/lib/site';

/**
 * Клиентский трекер внутренней аналитики.
 *
 * Никаких Google Analytics/Яндекс.Метрики: событие уходит на свой
 * /api/analytics/track и попадает в Supabase (`widget_events`). Трекаем только
 * ключевые шаги воронки виджета, иначе таблица растёт быстрее, чем её успевают
 * читать.
 *
 * Модуль безопасно импортировать в клиентские компоненты: без `window` он
 * ничего не делает. Ошибка сети не должна влиять на UI — трекер «выстрелил и
 * забыл».
 */

const TRACK_ENDPOINT = `${publicPath('/api/analytics/track').replace(/\/+$/, '')}/`;

export type AnalyticsEventName = 'widget_opened' | 'booking_started' | 'booking_completed';

export interface AnalyticsEventPayload {
  /** Публичный ключ виджета. Без него событие не привязать к клиенту. */
  apiKey?: string;
  /** id диалога: позволяет связать событие с диалогом в журнале. */
  sessionId?: string;
  metadata?: Record<string, string | number | boolean>;
}

/** Отправка события. Никогда не бросает и не ждёт ответа. */
export function trackEvent(event: AnalyticsEventName, payload: AnalyticsEventPayload = {}): void {
  if (typeof window === 'undefined') return;

  const body = JSON.stringify({
    api_key: payload.apiKey || '',
    event,
    ...(payload.sessionId ? { session_id: payload.sessionId } : {}),
    ...(payload.metadata ? { metadata: payload.metadata } : {}),
  });

  try {
    void fetch(TRACK_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body,
      credentials: 'omit',
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // fetch может отсутствовать в очень старых браузерах — статистика не
    // повод ломать страницу.
  }
}

export function trackWidgetOpened(apiKey: string, sessionId?: string): void {
  trackEvent('widget_opened', { apiKey, sessionId });
}

export function trackBookingStarted(
  apiKey: string,
  metadata: Record<string, string | number | boolean> = {},
): void {
  trackEvent('booking_started', { apiKey, metadata });
}

export function trackBookingCompleted(
  apiKey: string,
  metadata: Record<string, string | number | boolean> = {},
): void {
  trackEvent('booking_completed', { apiKey, metadata });
}

/**
 * Старый dataLayer-трекер сайта. Оставлен для обратной совместимости: страницы
 * /web, /ai-agents и калькулятор продолжают пушить события в dataLayer, если он
 * включён в data/analytics.json.
 */
export function track(enabled: boolean, event: string, data?: Record<string, string | number>): void {
  if (!enabled || typeof window === 'undefined') return;
  const layer = (window as unknown as { dataLayer?: Array<Record<string, unknown>> }).dataLayer;
  layer?.push?.({ event, ...(data || {}) });
}
