import type { TaskSchedule } from './types';

/**
 * Расписания задач. Пока три пресета вместо произвольного cron:
 * manual, nightly (каждую ночь) и weekly (по понедельникам).
 *
 * Часы считаются в UTC, потому что сервер Render живёт в UTC. Для Тбилиси
 * (UTC+4) nightly в 02:00 UTC — это 06:00 утра; если понадобится ровно
 * «ночь по Тбилиси», добавим timezone в config, не меняя формат schedule.
 */

const NIGHTLY_HOUR_UTC = 2;

function nextNightly(from: Date): Date {
  const next = new Date(from.getTime());
  next.setUTCHours(NIGHTLY_HOUR_UTC, 0, 0, 0);
  if (next.getTime() <= from.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next;
}

function nextWeekly(from: Date): Date {
  // Понедельник = 1. Если сегодня понедельник и время ещё не прошло — сегодня.
  const next = new Date(from.getTime());
  next.setUTCHours(NIGHTLY_HOUR_UTC, 0, 0, 0);
  let delta = (1 - next.getUTCDay() + 7) % 7;
  if (delta === 0 && next.getTime() <= from.getTime()) delta = 7;
  next.setUTCDate(next.getUTCDate() + delta);
  return next;
}

/** Следующее окно запуска; null — задача только для ручного запуска. */
export function computeNextRunAt(schedule: TaskSchedule, from = new Date()): string | null {
  if (schedule === 'manual') return null;
  const next = schedule === 'nightly' ? nextNightly(from) : nextWeekly(from);
  return next.toISOString();
}

/** Пора ли запускать задачу по расписанию. */
export function isDue(nextRunAt: string | null, now = new Date()): boolean {
  if (!nextRunAt) return false;
  const at = new Date(nextRunAt).getTime();
  return Number.isFinite(at) && at <= now.getTime();
}

/** Человеческая подпись расписания для таблицы. */
export function scheduleLabel(schedule: TaskSchedule): string {
  switch (schedule) {
    case 'nightly':
      return 'Каждую ночь';
    case 'weekly':
      return 'По понедельникам';
    default:
      return 'Вручную';
  }
}
