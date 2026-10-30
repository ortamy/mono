import { z } from 'zod';

import { checkRateLimit } from '@/lib/rate-limit';
import { recordWidgetEvent } from '@/lib/widget-metrics';
import {
  WIDGET_TRACK_EVENTS,
  recordWidgetEventInDb,
  resolveWidgetClient,
  widgetEventStageFor,
  widgetEventTypeFor,
} from '@/lib/widget-events';

/**
 * POST /api/analytics/track — публичный приёмник ключевых событий виджета.
 *
 * Только три события: widget_opened, booking_started, booking_completed.
 * Сообщения и открытия старых версий виджета по-прежнему приходят через
 * /api/widget/metrics; новые версии шлют сюда.
 *
 * С v2 добавлены granular-события UI (block rendered, slot selected, pass
 * action, handoff). В БД они пишутся как metadata.event при существующем
 * event_type, чтобы не менять CHECK и не ломать старые отчёты.
 *
 * Роут публичный, потому что виджет живёт на чужих доменах, но:
 *  - неизвестные api_key не создают строк (иначе любой набьёт мусор);
 *  - есть лимит на пару ключ+IP;
 *  - ошибка записи не влияет на чат: ответ всегда 200.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

const schema = z.object({
  api_key: z.string().trim().min(1).max(200),
  event: z.enum(WIDGET_TRACK_EVENTS),
  session_id: z.string().trim().max(120).optional(),
  metadata: z
    .record(
      z.string(),
      z.union([z.string().max(300), z.number().finite(), z.boolean()]),
    )
    .optional(),
});

const RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 120 };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsJsonHeaders });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  });
}

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: 'Некорректный JSON' }, 400);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте событие' }, 400);
  }

  const { api_key: apiKey, event, session_id: sessionId, metadata } = parsed.data;
  const ip = ipOf(request);

  const limit = await checkRateLimit(`analytics:${apiKey}:${ip}`, RATE_LIMIT);
  if (limit.limited) {
    // Для аналитики 429 бессмысленен: виджет не должен показывать ошибку.
    return json({ ok: true, throttled: true });
  }

  const resolved = await resolveWidgetClient(apiKey);
  if (!resolved.known) {
    // Не раскрываем, существует ли ключ: просто не пишем событие.
    return json({ ok: false });
  }

  const base = { clientId: resolved.clientId, sessionId };
  const eventType = widgetEventTypeFor(event);
  const stage = widgetEventStageFor(event);
  const granularMetadata = {
    ...metadata,
    event,
    ...(stage ? { stage } : {}),
    pilot: resolved.pilot,
  };

  if (event === 'widget_opened') {
    recordWidgetEvent(apiKey, 'open');
  }
  if (event === 'booking_completed') {
    recordWidgetEvent(apiKey, 'lead');
  }

  await recordWidgetEventInDb({
    ...base,
    eventType,
    metadata: granularMetadata,
  });
  return json({ ok: true });
}
