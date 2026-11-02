import { logsFor } from '@/lib/accounts/server';
import type { Account } from '@/lib/accounts/types';
import * as store from '@/lib/agents/store';
import { bookingOwnerKey, listBookingsForOwner } from '@/lib/bookings';
import { filterClientAgents } from '@/lib/dashboard-scope';
import type { DashboardOverview, DashboardSeriesPoint } from '@/lib/dashboard-metrics-types';
import { listLeadsFiltered } from '@/lib/leads/server';
import { listWidgetEventsSince, type WidgetEventRecord } from '@/lib/widget-events';
import { feedbackSince } from '@/lib/widget-feedback';

export type { DashboardOverview, DashboardSeriesPoint, WidgetFeedbackSummary } from '@/lib/dashboard-metrics-types';

/**
 * Срез кабинета за 30 дней: диалоги, заявки, записи, спасённые диалоги,
 * качество ответов, очередь одобрений и агенты.
 *
 * Почему отдельный модуль, а не логика в роуте: те же числа нужны SMB-обзору,
 * Mid-обзору и «Результатам». Один расчёт — один смысл: иначе «записей» в
 * обзоре и в результатах однажды разойдутся.
 *
 * Всё считается из реальных таблиц и только по одному `accountId`. Никаких
 * моков: если таблицы нет, возвращается ноль и флаг `sources`, а панель
 * показывает пустое состояние. Демо-аккаунт получает свои данные отдельно, в
 * `lib/dashboard-mock.ts`.
 *
 * Аккаунт передаётся целиком, а не только id: числу агентов нужна вертикаль
 * (`filterClientAgents`), иначе Mid-обзор показывал бы «0/4» там, где список
 * агентов уже отдаёт одну роль. Один и тот же скоуп в обоих роутах — иначе
 * панель и её счётчик начинают спорить.
 */

const RANGE_DAYS = 30;

function tbilisiDayKey(value: string | Date): string | null {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Ключи последних N дней в локали Тбилиси, от старого к новому. */
function lastDayKeys(days: number, now = new Date()): string[] {
  const keys: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = tbilisiDayKey(date);
    if (key) keys.push(key);
  }
  return keys;
}

function eventName(event: WidgetEventRecord): string | null {
  const value = event.metadata?.event;
  return typeof value === 'string' ? value : null;
}

function isCompletedBooking(event: WidgetEventRecord): boolean {
  if (event.eventType !== 'booking') return false;
  const name = eventName(event);
  const stage = event.metadata?.stage;
  return (
    stage === 'completed' ||
    name === 'booking_completed' ||
    name === 'canvas_completed'
  );
}

export async function buildDashboardOverview(
  account: Pick<Account, 'id' | 'email' | 'clinicName'>,
): Promise<DashboardOverview> {
  const { id: accountId } = account;
  const now = new Date();
  const start = new Date(now.getTime() - RANGE_DAYS * 24 * 60 * 60 * 1000);
  const startIso = start.toISOString();
  const dayKeys = lastDayKeys(RANGE_DAYS, now);
  const seriesByDay = new Map<string, DashboardSeriesPoint>(
    dayKeys.map((date) => [date, { date, dialogs: 0, bookings: 0, leads: 0 }]),
  );

  const [logs, leads, bookings, events, feedback, drafts, agents] = await Promise.all([
    logsFor(accountId, 500).catch((error: unknown) => {
      console.warn('[dashboard-metrics] logs read failed:', error instanceof Error ? error.message : error);
      return [];
    }),
    listLeadsFiltered({ accountId, days: RANGE_DAYS, limit: 2000 }).catch((error: unknown) => {
      console.warn('[dashboard-metrics] leads read failed:', error instanceof Error ? error.message : error);
      return [];
    }),
    listBookingsForOwner(bookingOwnerKey({ accountId }), 1000).catch((error: unknown) => {
      console.warn('[dashboard-metrics] bookings read failed:', error instanceof Error ? error.message : error);
      return [];
    }),
    listWidgetEventsSince(startIso, accountId).catch((error: unknown) => {
      console.warn('[dashboard-metrics] events read failed:', error instanceof Error ? error.message : error);
      return null;
    }),
    feedbackSince(accountId, startIso).catch((error: unknown) => {
      console.warn('[dashboard-metrics] feedback read failed:', error instanceof Error ? error.message : error);
      return null;
    }),
    store.listActionDrafts({ accountId, limit: 200 }).catch((error: unknown) => {
      console.warn('[dashboard-metrics] action queue read failed:', error instanceof Error ? error.message : error);
      return [];
    }),
    store.listAgents({ category: 'client' }).catch((error: unknown) => {
      console.warn('[dashboard-metrics] agents read failed:', error instanceof Error ? error.message : error);
      return [];
    }),
  ]);

  // Диалог = одна сессия посетителя. Считаем по первому сообщению в окне,
  // иначе беседа, начатая до периода, не попала бы в «30 дней» вовсе.
  const dialogFirstAt = new Map<string, string>();
  for (const entry of logs) {
    const current = dialogFirstAt.get(entry.dialogId);
    if (!current || entry.createdAt < current) dialogFirstAt.set(entry.dialogId, entry.createdAt);
  }
  let dialogs = 0;
  for (const firstAt of Array.from(dialogFirstAt.values())) {
    if (Date.parse(firstAt) < start.getTime()) continue;
    dialogs += 1;
    const day = tbilisiDayKey(firstAt);
    const point = day ? seriesByDay.get(day) : undefined;
    if (point) point.dialogs += 1;
  }

  for (const lead of leads) {
    const day = tbilisiDayKey(lead.createdAt);
    const point = day ? seriesByDay.get(day) : undefined;
    if (point) point.leads += 1;
  }

  const nowMs = now.getTime();
  let upcomingBookings = 0;
  let bookingsInRange = 0;
  for (const booking of bookings) {
    if (Date.parse(booking.createdAt) >= start.getTime()) {
      bookingsInRange += 1;
      const day = tbilisiDayKey(booking.createdAt);
      const point = day ? seriesByDay.get(day) : undefined;
      if (point) point.bookings += 1;
    }
    if (Date.parse(booking.startTime) >= nowMs) upcomingBookings += 1;
  }

  const handoffSessions = new Set<string>();
  const completedSessions = new Set<string>();
  let handoffsShown = 0;
  for (const event of events ?? []) {
    const name = eventName(event);
    if (name === 'handoff_shown') {
      handoffsShown += 1;
      if (event.sessionId) handoffSessions.add(event.sessionId);
    }
    if (event.sessionId && isCompletedBooking(event)) completedSessions.add(event.sessionId);
  }
  let handoffsSaved = 0;
  for (const sessionId of Array.from(handoffSessions)) {
    if (completedSessions.has(sessionId)) handoffsSaved += 1;
  }

  let approvalsPending = 0;
  let actionsExecuted = 0;
  for (const draft of drafts) {
    if (draft.status === 'pending') approvalsPending += 1;
    if (
      draft.status === 'approved' &&
      draft.executedAt &&
      Date.parse(draft.executedAt) >= start.getTime()
    ) {
      actionsExecuted += 1;
    }
  }

  // Счётчик агентов обязан совпадать со списком в кабинете: тот же скоуп по
  // вертикали, иначе Mid-обзор покажет роли, которых клиент в «Агентах» не видит.
  const visibleAgents = filterClientAgents(agents, account);

  return {
    generatedAt: now.toISOString(),
    rangeDays: RANGE_DAYS,
    dialogs,
    leads: leads.length,
    bookings: bookingsInRange,
    upcomingBookings,
    handoffsShown,
    handoffsSaved,
    feedback,
    series: Array.from(seriesByDay.values()),
    approvalsPending,
    actionsExecuted,
    agents: {
      total: visibleAgents.length,
      running: visibleAgents.filter((agent) => agent.status === 'running').length,
    },
    sources: { events: events !== null, feedback: feedback !== null },
  };
}
