'use client';

import { ANNOUNCEMENT_ID } from '@/lib/announcement';
import { GOALS, trackGoal } from '@/lib/metrika';
import { track } from '@/lib/track';

/**
 * События анонса — в две уже существующие системы метрик сайта.
 *
 * 1. Яндекс.Метрика (`trackGoal`): цель `banner_impression` / `banner_click`
 *    с параметром `banner_id`. Работает, когда задан NEXT_PUBLIC_METRIKA_ID.
 * 2. dataLayer (`track`): для GA4/GTM, если он включён в data/analytics.json.
 *    События пушатся всегда — при отсутствии слоя `track` молча выходит.
 *
 * Почему не fetch: клик по баннеру уводит на /marketplace, и обычный запрос
 * мог бы не успеть. Метрика и dataLayer отправляются синхронно, до перехода.
 * Ошибки глушатся: аналитика не имеет права ломать CTA.
 */

export type AnnouncementEvent = 'banner_impression' | 'banner_click';

export function trackAnnouncementEvent(event: AnnouncementEvent, pathname: string): void {
  if (typeof window === 'undefined') return;

  const params = { banner_id: ANNOUNCEMENT_ID, page: pathname };
  const goal = event === 'banner_click' ? GOALS.bannerClick : GOALS.bannerImpression;

  try {
    trackGoal(goal, params);
    track(true, event, params);
  } catch {
    // Метрика/слой недоступны — переход всё равно должен состояться.
  }
}
