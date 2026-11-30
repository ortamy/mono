import { accountByApiKey } from '@/lib/accounts/server';
import { isSelfServeKey } from '@/lib/accounts/types';
import { getPilotClient } from '@/lib/pilot-clients';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Журнал событий виджета для внутренней аналитики.
 *
 * `account_chat_logs` хранит переписку, но не отвечает на вопрос «сколько раз
 * открыли виджет и сколько открытий дошли до заявки». Поэтому события пишутся
 * отдельно, в `widget_events` (миграция 007).
 *
 * Таблица может отсутствовать: миграции в этом проекте применяются вручную в
 * SQL Editor. Модуль не должен ронять чат или дашборд из-за этого — запись
 * молча пропускается, а чтение возвращает `null`, чтобы вызывающий код мог
 * показать файловый fallback и честную подпись.
 */

export type WidgetEventType = 'open' | 'message' | 'booking';

/**
 * Имена событий, которые принимает `/api/analytics/track`.
 *
 * В таблице `widget_events.event_type` остаётся три значения (CHECK из
 * миграции 007), а granular event живёт в `metadata.event`. Так новые события
 * не требуют миграции, а существующие отчёты по open/message/booking не
 * ломаются.
 */
export const WIDGET_TRACK_EVENTS = [
  'widget_opened',
  'booking_started',
  'booking_completed',
  'ui_block_rendered',
  'ui_block_error',
  'slot_viewed',
  'slot_selected',
  'canvas_completed',
  'pass_viewed',
  'pass_action',
  'handoff_shown',
  'handoff_first_reply',
  /**
   * Вызов WebMCP-инструмента подготовки записи (`mono_prepare_booking`).
   *
   * Событие — единственная точка замера воронки «агент → панель»: пишется,
   * когда панель с сеткой уже открыта, то есть видимый эффект состоялся.
   * Без него в allowlist трекер отвечал 400, и замер терялся.
   */
  'webmcp_prepare',
] as const

export type WidgetTrackEvent = (typeof WIDGET_TRACK_EVENTS)[number]

/** К какому старому event_type привязать granular-событие. */
export function widgetEventTypeFor(event: WidgetTrackEvent): WidgetEventType {
  if (event === 'widget_opened') return 'open'
  if (
    event === 'booking_started' ||
    event === 'booking_completed' ||
    event === 'canvas_completed' ||
    event === 'pass_viewed' ||
    event === 'pass_action'
  ) {
    return 'booking'
  }
  return 'message'
}

/** Стадия брони для старых отчётов; у остальных событий её нет. */
export function widgetEventStageFor(event: WidgetTrackEvent): 'started' | 'completed' | undefined {
  if (event === 'booking_started') return 'started'
  if (event === 'booking_completed' || event === 'canvas_completed') return 'completed'
  return undefined
}

export interface WidgetEventInput {
  /** null — пилотный клиент без строки в accounts. */
  clientId: string | null;
  eventType: WidgetEventType;
  sessionId?: string;
  metadata?: Record<string, unknown>;
}

export interface WidgetEventRecord {
  clientId: string | null;
  eventType: WidgetEventType;
  /** Сессия виджета: по ней связываются handoff и завершённая запись. */
  sessionId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

interface WidgetEventRow {
  client_id: string | null;
  event_type: WidgetEventType;
  session_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ResolvedWidgetClient {
  /** Ключ принадлежит пилоту или аккаунту self-serve. */
  known: boolean;
  /** id аккаунта в accounts; null у пилотов. */
  clientId: string | null;
  pilot: boolean;
  widgetEnabled: boolean;
}

/**
 * Кому принадлежит публичный ключ виджета.
 *
 * Нужен трекеру, чтобы не писать события по мусорным ключам и связать событие
 * с аккаунтом. Ошибка чтения аккаунта не должна ломать статистику: считаем
 * ключ неизвестным, а не бросаем 500 в браузер посетителя.
 */
export async function resolveWidgetClient(apiKey: string): Promise<ResolvedWidgetClient> {
  const pilot = getPilotClient(apiKey);
  if (pilot) return { known: true, clientId: null, pilot: true, widgetEnabled: true };

  if (!isSelfServeKey(apiKey)) {
    return { known: false, clientId: null, pilot: false, widgetEnabled: false };
  }

  try {
    const account = await accountByApiKey(apiKey);
    if (!account) return { known: false, clientId: null, pilot: false, widgetEnabled: false };
    return {
      known: true,
      clientId: account.id,
      pilot: false,
      widgetEnabled: account.widgetEnabled,
    };
  } catch (error) {
    console.warn(
      '[widget-events] client lookup failed:',
      error instanceof Error ? error.message : error,
    );
    return { known: false, clientId: null, pilot: false, widgetEnabled: false };
  }
}

let missingTableWarned = false;

function isMissingTable(message: string): boolean {
  return /42P01|does not exist|Could not find the table|schema cache/i.test(message);
}

export async function recordWidgetEventInDb(input: WidgetEventInput): Promise<void> {
  try {
    if (!(await isSupabaseReady())) return;
    const client = serviceClient();
    if (!client) return;

    const { error } = await client.from('widget_events').insert({
      client_id: input.clientId,
      event_type: input.eventType,
      session_id: input.sessionId?.slice(0, 120) || null,
      metadata: input.metadata || {},
    });

    if (error) {
      if (isMissingTable(error.message)) {
        if (!missingTableWarned) {
          missingTableWarned = true;
          console.warn(
            '[widget-events] table widget_events is missing — run supabase/migrations/007_analytics.sql',
          );
        }
        return;
      }
      console.warn('[widget-events] insert failed:', error.message);
    }
  } catch (error) {
    console.warn('[widget-events] insert failed:', error instanceof Error ? error.message : error);
  }
}

/**
 * События за период. `null` — таблицы ещё нет (или чтение не удалось), значит
 * дашборд должен взять файловый счётчик `lib/widget-metrics.ts`.
 *
 * `clientId` сужает выборку до одного аккаунта. Для кабинета это обязательно:
 * без фильтра в процесс попадают события всех клиентов, а «показать только
 * свои» на клиенте — маскировка, а не изоляция.
 */
export async function listWidgetEventsSince(
  sinceIso: string,
  clientId?: string,
): Promise<WidgetEventRecord[] | null> {
  try {
    if (!(await isSupabaseReady())) return null;
    const client = serviceClient();
    if (!client) return null;

    let query = client
      .from('widget_events')
      .select('client_id, event_type, session_id, metadata, created_at')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: true })
      .limit(20_000);
    if (clientId) query = query.eq('client_id', clientId);

    const { data, error } = await query;

    if (error) {
      if (isMissingTable(error.message)) return null;
      console.warn('[widget-events] read failed:', error.message);
      return null;
    }

    return ((data || []) as WidgetEventRow[]).map((row) => ({
      clientId: row.client_id,
      eventType: row.event_type,
      sessionId: row.session_id,
      metadata: row.metadata,
      createdAt: row.created_at,
    }));
  } catch (error) {
    console.warn('[widget-events] read failed:', error instanceof Error ? error.message : error);
    return null;
  }
}
