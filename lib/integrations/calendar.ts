import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { addDays, tbilisiNow, type TimeRange } from '@/lib/booking';
import { parseIcsBusy } from './ics';
import { IntegrationUrlError, assertFetchableUrl } from './url';

/**
 * Чтение занятости из ICS-календаря компании.
 *
 * Ссылка на «секретный адрес iCal» — это пароль: запрос идёт без OAuth, но
 * результат нужен только интервалами. Ответ кэшируется на минуту: иначе каждое
 * сообщение в виджете тянуло бы чужой календарь, а Google начал бы отдавать 429.
 *
 * Ошибка календаря не должна ломать запись: возвращаем `ok:false`, и вызывающий
 * работает по своим слотам (L0). Молча подставлять «свободно» нельзя — это
 * ровно тот овербукинг, от которого интеграция и защищает.
 */

const CACHE_TTL_MS = 60_000;
const LOOKAHEAD_DAYS = 14;
const TIMEOUT_MS = 4_000;
const MAX_ICS_BYTES = 512 * 1024;

export type CalendarBusyResult = {
  ok: boolean;
  /** Занятые интервалы по дням `YYYY-MM-DD`. */
  byDate: Record<string, TimeRange[]>;
  events: number;
  occurrences: number;
  error?: string;
  /** Для диагностики в кабинете: когда читали календарь. */
  fetchedAt: string;
};

type CacheEntry = { expires: number; result: CalendarBusyResult };

const cache = new Map<string, CacheEntry>();

function cacheKey(url: string, from: string, to: string): string {
  return `${url}|${from}|${to}`;
}

/**
 * Скачать и разобрать ICS.
 *
 * `force` — для кнопки «Проверить календарь»: тест должен идти в сеть, а не
 * показывать вчерашний кэш.
 */
export async function fetchBusySlots(
  icsUrl: string,
  options: { days?: number; now?: Date; force?: boolean } = {},
): Promise<CalendarBusyResult> {
  const url = icsUrl.trim();
  if (!url) {
    return { ok: false, byDate: {}, events: 0, occurrences: 0, error: 'Ссылка на календарь не задана.', fetchedAt: new Date().toISOString() };
  }

  const days = Math.max(1, Math.min(options.days ?? LOOKAHEAD_DAYS, 60));
  const today = tbilisiNow(options.now).date;
  const to = addDays(today, days);
  const key = cacheKey(url, today, to);

  if (!options.force) {
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.result;
  }

  const fetchedAt = new Date().toISOString();

  try {
    const target = await assertFetchableUrl(url);

    const response = await fetch(target, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5',
        'user-agent': 'mono-integrations/1.0 (+https://mono.ge)',
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        byDate: {},
        events: 0,
        occurrences: 0,
        error: `Календарь ответил ${response.status}. Проверьте, что ссылка открывается без входа в аккаунт.`,
        fetchedAt,
      };
    }

    const text = await response.text();
    if (text.length > MAX_ICS_BYTES) {
      return { ok: false, byDate: {}, events: 0, occurrences: 0, error: 'Календарь слишком большой (больше 512 КБ).', fetchedAt };
    }
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      return { ok: false, byDate: {}, events: 0, occurrences: 0, error: 'По ссылке не ICS-календарь. Нужен адрес с расширением .ics или «секретный адрес iCal».', fetchedAt };
    }

    const parsed = parseIcsBusy(text, { from: today, to });
    const result: CalendarBusyResult = {
      ok: true,
      byDate: parsed.byDate,
      events: parsed.events,
      occurrences: parsed.occurrences,
      fetchedAt,
    };

    cache.set(key, { expires: Date.now() + CACHE_TTL_MS, result });
    // Чистим старые ключи этого же URL, чтобы Map не рос бесконечно.
    for (const cacheKeyEntry of Array.from(cache.keys())) {
      if (!cacheKeyEntry.startsWith(`${url}|`)) continue;
      if (cacheKeyEntry === key) continue;
      const entry = cache.get(cacheKeyEntry);
      if (!entry || entry.expires <= Date.now()) cache.delete(cacheKeyEntry);
    }

    return result;
  } catch (error) {
    if (error instanceof IntegrationUrlError) {
      return { ok: false, byDate: {}, events: 0, occurrences: 0, error: error.message, fetchedAt };
    }
    const aborted = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return {
      ok: false,
      byDate: {},
      events: 0,
      occurrences: 0,
      error: aborted ? 'Календарь не ответил за 4 секунды.' : 'Не удалось скачать календарь. Проверьте ссылку.',
      fetchedAt,
    };
  }
}

/** Только для тестов: сбросить кэш между кейсами. */
export function clearCalendarCache(): void {
  cache.clear();
}

export type CalendarBooking = {
  id: string;
  service: string;
  startTime: string;
  endTime: string;
  clientName?: string;
};

function icsStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function icsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Серверный ICS для confirmed-брони. Это «calendar write» без OAuth-интеграции:
 * событие выгружается файлом, который можно отдать в календарь клиники.
 * Секретов и чужих данных внутри нет — только услуга, время и id.
 */
export function bookingToIcs(booking: CalendarBooking): string {
  const start = icsStamp(booking.startTime);
  const end = icsStamp(booking.endTime);
  const stamp = icsStamp(new Date().toISOString());
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//mono//bookings//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsText(booking.id)}@mono.ge`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${icsText(booking.service || 'Запись')}`,
    `DESCRIPTION:${icsText('Подтверждённая запись через mono.')}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/** Экспорт ICS в файл. Ошибка не должна отменять уже созданную бронь. */
export async function exportBookingIcs(
  booking: CalendarBooking,
  directory = process.env.MONO_BOOKINGS_ICS_DIR || join(process.cwd(), 'data', 'bookings-ics'),
): Promise<string> {
  const file = join(directory, `${booking.id.replace(/[^a-zA-Z0-9_-]/g, '')}.ics`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bookingToIcs(booking), 'utf8');
  return file;
}
