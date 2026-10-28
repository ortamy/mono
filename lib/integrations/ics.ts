import type { TimeRange } from '@/lib/booking';

/**
 * Минимальный, но честный парсер ICS (iCalendar) для чтения занятости.
 *
 * Зачем свой: тянуть `node-ical` ради одного поля DTSTART/DTEND — лишняя
 * зависимость в бандле, а формат события простой. Чего здесь нет и почему:
 *   - SUMMARY/DESCRIPTION не читаются вообще: в названиях приёмов бывают имена
 *     клиентов. Нам нужны только интервалы (приватность + защита промпта);
 *   - VALARM, VTIMEZONE, вложения и гости игнорируются;
 *   - сложные RRULE (MONTHLY/YEARLY с BYSETPOS) не разворачиваются полностью:
 *     такое событие учитывается только первым вхождением. Лучше пропустить
 *     повтор, чем заблокировать весь календарь.
 *
 * Время: Google/Apple отдают либо `DTSTART;TZID=…`, либо `…Z`. Оба варианта
 * приводятся к зоне компании (Asia/Tbilisi). Событие без TZID и без Z считаем
 * локальным временем компании — это самый частый и самый безопасный случай.
 */

const CLINIC_TZ = 'Asia/Tbilisi';
const MAX_ICS_BYTES = 512 * 1024;
const MAX_OCCURRENCES = 500;

type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

type ParsedDate = {
  /** all-day (`VALUE=DATE`) — занимает весь день. */
  dateOnly: boolean;
  /** Время в UTC (`...Z`). */
  utc: boolean;
  /** TZID из параметров, например `Europe/Berlin`. */
  timeZone?: string;
  wall: WallTime;
};

type RawEvent = {
  start: ParsedDate;
  end?: ParsedDate;
  rrule?: string;
  exdates: ParsedDate[];
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isValidWall(wall: WallTime): boolean {
  return (
    wall.year >= 1970 &&
    wall.year <= 2100 &&
    wall.month >= 1 &&
    wall.month <= 12 &&
    wall.day >= 1 &&
    wall.day <= 31 &&
    wall.hour >= 0 &&
    wall.hour <= 23 &&
    wall.minute >= 0 &&
    wall.minute <= 59 &&
    wall.second >= 0 &&
    wall.second <= 59
  );
}

/** Разбор `20261028T120000`, `20261028`, с суффиксом `Z`. */
function parseDateValue(raw: string, dateOnlyHint: boolean, timeZone?: string): ParsedDate | null {
  const value = raw.trim();
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?(Z)?$/.exec(value);
  if (!match) return null;

  const wall: WallTime = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4] ?? 0),
    minute: Number(match[5] ?? 0),
    second: Number(match[6] ?? 0),
  };
  if (!isValidWall(wall)) return null;

  return {
    dateOnly: dateOnlyHint || !match[4],
    utc: Boolean(match[7]),
    timeZone,
    wall,
  };
}

/** Смещение зоны в миллисекундах для конкретного момента (учитывает DST). */
function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));

  const pick = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    pick('year'),
    pick('month') - 1,
    pick('day'),
    pick('hour'),
    pick('minute'),
    pick('second'),
  );

  return asUtc - instantMs;
}

/** Настенное время зоны → абсолютный момент. */
function wallToInstant(wall: WallTime, timeZone: string): Date {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  // Два прохода: на границе перехода на летнее время смещение меняется.
  let offset = zoneOffsetMs(asUtc, timeZone);
  offset = zoneOffsetMs(asUtc - offset, timeZone);
  return new Date(asUtc - offset);
}

function dateToInstant(parsed: ParsedDate): Date {
  if (parsed.utc) {
    return new Date(
      Date.UTC(
        parsed.wall.year,
        parsed.wall.month - 1,
        parsed.wall.day,
        parsed.wall.hour,
        parsed.wall.minute,
        parsed.wall.second,
      ),
    );
  }

  // Без TZID и без Z считаем время временем компании.
  return wallToInstant(parsed.wall, parsed.timeZone ?? CLINIC_TZ);
}

function startOfDayInstant(isoDate: string): Date {
  return wallToInstant({ ...wallFromIso(isoDate), hour: 0, minute: 0, second: 0 }, CLINIC_TZ);
}

function wallFromIso(isoDate: string): WallTime {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    const now = new Date();
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
      hour: 0,
      minute: 0,
      second: 0,
    };
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]), hour: 0, minute: 0, second: 0 };
}

function addDaysToWall(wall: WallTime, days: number): WallTime {
  const base = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + days));
  return {
    ...wall,
    year: base.getUTCFullYear(),
    month: base.getUTCMonth() + 1,
    day: base.getUTCDate(),
  };
}

function dayDiff(a: WallTime, b: WallTime): number {
  const first = Date.UTC(a.year, a.month - 1, a.day);
  const second = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((second - first) / 86_400_000);
}

/** 0 = воскресенье, как getUTCDay; для BYDAY переводим в MO..SU. */
function weekdayShort(wall: WallTime): string {
  const day = new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay();
  return ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][day];
}

function parseIcsDateProperty(line: string): ParsedDate | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;

  const left = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const segments = left.split(';');
  const name = segments[0]?.toUpperCase();
  if (name !== 'DTSTART' && name !== 'DTEND' && name !== 'EXDATE') return null;

  const params = new Map<string, string>();
  for (const segment of segments.slice(1)) {
    const eq = segment.indexOf('=');
    if (eq > 0) params.set(segment.slice(0, eq).toUpperCase(), segment.slice(eq + 1));
  }

  // EXDATE может содержать несколько дат через запятую — берём первую.
  const first = value.split(',')[0] ?? '';
  return parseDateValue(first, params.get('VALUE')?.toUpperCase() === 'DATE', params.get('TZID'));
}

function parseRrule(line: string): string | undefined {
  const colon = line.indexOf(':');
  if (colon < 0) return undefined;
  return line.slice(colon + 1).trim() || undefined;
}

function parseEvents(ics: string): RawEvent[] {
  const unfolded = ics.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
  const lines = unfolded.split('\n');

  const events: RawEvent[] = [];
  let current: Partial<RawEvent> | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.toUpperCase() === 'BEGIN:VEVENT') {
      current = { exdates: [] };
      continue;
    }
    if (trimmed.toUpperCase() === 'END:VEVENT') {
      if (current?.start) {
        events.push({
          start: current.start,
          end: current.end,
          rrule: current.rrule,
          exdates: current.exdates ?? [],
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const upper = trimmed.toUpperCase();
    if (upper.startsWith('DTSTART')) {
      const parsed = parseIcsDateProperty(trimmed);
      if (parsed) current.start = parsed;
    } else if (upper.startsWith('DTEND')) {
      const parsed = parseIcsDateProperty(trimmed);
      if (parsed) current.end = parsed;
    } else if (upper.startsWith('EXDATE')) {
      const parsed = parseIcsDateProperty(trimmed);
      if (parsed) current.exdates = [...(current.exdates ?? []), parsed];
    } else if (upper.startsWith('RRULE')) {
      current.rrule = parseRrule(trimmed);
    }
  }

  return events;
}

type Rule = {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | null;
  interval: number;
  count?: number;
  until?: Date;
  byDay: string[];
};

function parseRule(raw: string | undefined): Rule | null {
  if (!raw) return null;
  const parts = new Map<string, string>();
  for (const chunk of raw.split(';')) {
    const eq = chunk.indexOf('=');
    if (eq > 0) parts.set(chunk.slice(0, eq).toUpperCase(), chunk.slice(eq + 1).toUpperCase());
  }

  const freqRaw = parts.get('FREQ');
  const freq = freqRaw === 'DAILY' || freqRaw === 'WEEKLY' || freqRaw === 'MONTHLY' || freqRaw === 'YEARLY' ? freqRaw : null;
  const intervalRaw = Number(parts.get('INTERVAL') ?? 1);
  const countRaw = Number(parts.get('COUNT') ?? '');
  const untilRaw = parts.get('UNTIL');
  const byDay = (parts.get('BYDAY') ?? '')
    .split(',')
    .map((day) => day.trim().slice(-2))
    .filter((day) => ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].includes(day));

  let until: Date | undefined;
  if (untilRaw) {
    const parsed = parseDateValue(untilRaw, false);
    if (parsed) {
      until = dateToInstant(parsed);
      // UNTIL=20261231 — это «до конца дня», а не «до полуночи».
      if (parsed.dateOnly) until = new Date(until.getTime() + 86_400_000 - 1);
    }
  }

  return {
    freq,
    interval: Number.isFinite(intervalRaw) && intervalRaw > 0 ? Math.min(intervalRaw, 52) : 1,
    count: Number.isFinite(countRaw) && countRaw > 0 ? Math.min(countRaw, MAX_OCCURRENCES) : undefined,
    until,
    byDay,
  };
}

function occurrenceStarts(event: RawEvent, windowEnd: Date): Date[] {
  const first = dateToInstant(event.start);
  const rule = parseRule(event.rrule);
  if (!rule || !rule.freq) return [first];

  const starts: Date[] = [];
  const tz = event.start.timeZone ?? CLINIC_TZ;
  const durationMs = event.end
    ? Math.max(0, dateToInstant(event.end).getTime() - first.getTime())
    : event.start.dateOnly
      ? 86_400_000
      : 3_600_000;

  if (rule.freq === 'DAILY' || rule.freq === 'WEEKLY') {
    let cursor = event.start.wall;
    let guard = 0;

    while (guard < MAX_OCCURRENCES * 4) {
      guard += 1;
      const diff = dayDiff(event.start.wall, cursor);
      if (diff > 400) break;

      const weekIndex = Math.floor(diff / 7);
      const matchesDay =
        rule.byDay.length > 0
          ? rule.byDay.includes(weekdayShort(cursor))
          : weekdayShort(cursor) === weekdayShort(event.start.wall);
      const matchesInterval =
        rule.freq === 'DAILY' ? diff % rule.interval === 0 : weekIndex % rule.interval === 0;

      if (diff >= 0 && matchesDay && matchesInterval) {
        const instant = wallToInstant(cursor, tz);
        if (rule.until && instant > rule.until) break;

        starts.push(instant);
        if (rule.count !== undefined && starts.length >= rule.count) break;
        // Дальше окна продолжать незачем: занятость за пределами не нужна.
        if (instant.getTime() - durationMs > windowEnd.getTime()) break;
      }

      cursor = addDaysToWall(cursor, 1);
    }
  } else {
    // MONTHLY/YEARLY: только первое вхождение — осознанное ограничение.
    starts.push(first);
  }

  return starts;
}

/** Слияние пересекающихся интервалов внутри дня. */
function mergeRanges(ranges: TimeRange[]): TimeRange[] {
  const toMinutes = (value: string): number => {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
  };

  const sorted = ranges
    .map((range) => ({ start: toMinutes(range.start), end: toMinutes(range.end) }))
    .filter((range) => Number.isFinite(range.start) && Number.isFinite(range.end) && range.end > range.start)
    .sort((a, b) => a.start - b.start);

  const merged: { start: number; end: number }[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }

  return merged.map((range) => ({
    start: `${pad(Math.floor(range.start / 60))}:${pad(range.start % 60)}`,
    end: `${pad(Math.floor(range.end / 60))}:${pad(range.end % 60)}`,
  }));
}

function clinicDateAndClock(instant: Date): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);

  const pick = (type: Intl.DateTimeFormatPartTypes): string => parts.find((p) => p.type === type)?.value ?? '0';
  return {
    date: `${pick('year')}-${pick('month')}-${pick('day')}`,
    minutes: Number(pick('hour')) * 60 + Number(pick('minute')),
  };
}

export type IcsBusyResult = {
  byDate: Record<string, TimeRange[]>;
  events: number;
  /** Сколько событий/вхождений попало в окно. */
  occurrences: number;
};

/**
 * Разворачивает ICS в занятость по дням (ключ — `YYYY-MM-DD`).
 *
 * `from`/`to` — ISO-даты окна в зоне компании. Всё, что вне окна, отбрасывается.
 */
export function parseIcsBusy(
  ics: string,
  options: { from: string; to: string },
): IcsBusyResult {
  if (!ics || ics.length > MAX_ICS_BYTES) {
    return { byDate: {}, events: 0, occurrences: 0 };
  }

  const events = parseEvents(ics);
  const windowStart = startOfDayInstant(options.from);
  const windowEnd = new Date(startOfDayInstant(options.to).getTime() + 86_400_000);

  const buckets: Record<string, TimeRange[]> = {};
  let occurrences = 0;

  for (const event of events) {
    const starts = occurrenceStarts(event, windowEnd);
    const durationMs = event.end
      ? Math.max(0, dateToInstant(event.end).getTime() - dateToInstant(event.start).getTime())
      : event.start.dateOnly
        ? 86_400_000
        : 3_600_000;

    const excluded = new Set(
      event.exdates.map((date) => dateToInstant(date).toISOString()),
    );

    for (const start of starts) {
      if (excluded.has(start.toISOString())) continue;
      const end = new Date(start.getTime() + durationMs);
      if (end.getTime() <= windowStart.getTime() || start.getTime() >= windowEnd.getTime()) continue;

      const startLocal = clinicDateAndClock(start);
      const endLocal = clinicDateAndClock(end);

      const startMinutes = Math.max(0, startLocal.minutes);
      const endMinutes =
        endLocal.date === startLocal.date
          ? Math.min(24 * 60, endLocal.minutes === 0 ? 24 * 60 : endLocal.minutes)
          : 24 * 60;

      if (endMinutes <= startMinutes) continue;

      const range: TimeRange = {
        start: `${pad(Math.floor(startMinutes / 60))}:${pad(startMinutes % 60)}`,
        end:
          endMinutes >= 24 * 60
            ? '23:59'
            : `${pad(Math.floor(endMinutes / 60))}:${pad(endMinutes % 60)}`,
      };

      buckets[startLocal.date] = [...(buckets[startLocal.date] ?? []), range];
      occurrences += 1;
    }
  }

  const byDate: Record<string, TimeRange[]> = {};
  for (const [date, ranges] of Object.entries(buckets)) {
    byDate[date] = mergeRanges(ranges);
  }

  return { byDate, events: events.length, occurrences };
}
