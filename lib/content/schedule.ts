import type {
  ContentCalendarWeek,
  ContentScheduleRule,
  ContentSlot,
} from './types';

/**
 * Математика слотов Контент-центра.
 *
 * Никакого AI и никаких «оптимальных» времён: правило (дни, время, timezone)
 * приходит из `content_schedule`, а функция лишь раскладывает его на даты.
 * Чистая, без сети и БД, поэтому её поведение фиксируется тестами.
 *
 * Тбилиси живёт в UTC+4 круглый год, но реализация не хардкодит смещение:
 * `Intl.DateTimeFormat` с IANA-зоной даёт корректный результат и для зон с
 * переходом на летнее время. Это важно, потому что timezone — колонка в БД,
 * а не константа в компоненте.
 */

export const DEFAULT_CONTENT_TIMEZONE = 'Asia/Tbilisi';
export const DEFAULT_CONTENT_PUBLISH_TIME = '10:00';
export const DEFAULT_CONTENT_WEEKDAYS = [2, 4] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const DEFAULT_RULE: ContentScheduleRule = {
  timezone: DEFAULT_CONTENT_TIMEZONE,
  weekdays: [...DEFAULT_CONTENT_WEEKDAYS],
  publishTime: DEFAULT_CONTENT_PUBLISH_TIME,
  leadTimeHours: 24,
  minLeadHours: 6,
  reviewDeadlineHours: 12,
  maxPerWeek: 2,
  autoPublish: true,
  requireReview: true,
  pausedUntil: null,
};

/** Частичное правило → полное. Некорректные значения заменяются дефолтами. */
export function normalizeContentRule(
  input: Partial<ContentScheduleRule> = {},
): ContentScheduleRule {
  const timezone =
    typeof input.timezone === 'string' && input.timezone.trim()
      ? input.timezone.trim()
      : DEFAULT_RULE.timezone;

  const weekdays = Array.from(
    new Set(
      (Array.isArray(input.weekdays) ? input.weekdays : DEFAULT_RULE.weekdays)
        .map((day) => Number(day))
        .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7),
    ),
  ).sort((a, b) => a - b);

  return {
    timezone,
    weekdays: weekdays.length > 0 ? weekdays : [...DEFAULT_RULE.weekdays],
    publishTime: parsePublishTime(input.publishTime ?? DEFAULT_RULE.publishTime),
    leadTimeHours: clampInt(input.leadTimeHours, 1, 720, DEFAULT_RULE.leadTimeHours),
    minLeadHours: clampInt(input.minLeadHours, 0, 720, DEFAULT_RULE.minLeadHours),
    reviewDeadlineHours: clampInt(
      input.reviewDeadlineHours,
      0,
      720,
      DEFAULT_RULE.reviewDeadlineHours,
    ),
    maxPerWeek: clampInt(input.maxPerWeek, 1, 14, DEFAULT_RULE.maxPerWeek),
    autoPublish: input.autoPublish !== false,
    requireReview: input.requireReview !== false,
    pausedUntil: typeof input.pausedUntil === 'string' ? input.pausedUntil : null,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

export function parsePublishTime(value: string): string {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return DEFAULT_RULE.publishTime;
  return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

function publishTimeParts(value: string): { hour: number; minute: number } {
  const [hour, minute] = parsePublishTime(value).split(':').map(Number);
  return { hour, minute };
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** Локальная дата `YYYY-MM-DD`. */
  dateKey: string;
  /** ISO-день: 1=Пн … 7=Вс. */
  weekday: number;
}

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timezone: string): Intl.DateTimeFormat {
  const cached = partsFormatterCache.get(timezone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  partsFormatterCache.set(timezone, formatter);
  return formatter;
}

/** Локальные компоненты даты в указанной IANA-зоне. */
export function getZonedParts(date: Date, timezone: string): ZonedParts {
  const parts = partsFormatter(timezone).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value ?? '0';
    return Number(value);
  };
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour');
  const minute = pick('minute');
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    dateKey,
    weekday: isoWeekdayFromDateKey(dateKey),
  };
}

const offsetFormatterCache = new Map<string, Intl.DateTimeFormat>();

function offsetFormatter(timezone: string): Intl.DateTimeFormat {
  const cached = offsetFormatterCache.get(timezone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    timeZoneName: 'longOffset',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  offsetFormatterCache.set(timezone, formatter);
  return formatter;
}

/** Смещение зоны в минутах относительно UTC для конкретного инстанта. */
export function getTimeZoneOffsetMinutes(date: Date, timezone: string): number {
  const name =
    offsetFormatter(timezone).formatToParts(date).find((part) => part.type === 'timeZoneName')
      ?.value ?? 'GMT+00:00';

  // Node 20+ отдаёт `GMT+04:00`, некоторые среды — `GMT+4`.
  const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(name);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/**
 * Локальные дата+время в IANA-зоне → UTC-инстант.
 *
 * Два прохода нужны из-за перехода на летнее время: смещение в момент
 * «настенных часов» может отличаться от смещения в получившемся UTC.
 * Для Тбилиси это no-op, но функция не должна врать в других зонах.
 */
export function zonedDateTimeToUtc(
  dateKey: string,
  hour: number,
  minute: number,
  timezone: string,
): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstOffset = getTimeZoneOffsetMinutes(new Date(target), timezone);
  const candidate = target - firstOffset * MINUTE_MS;
  const secondOffset = getTimeZoneOffsetMinutes(new Date(candidate), timezone);
  return new Date(target - secondOffset * MINUTE_MS);
}

function dateKeyFromUtc(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

function dateKeyToUtcMs(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function isoWeekdayFromDateKey(dateKey: string): number {
  const day = new Date(dateKeyToUtcMs(dateKey)).getUTCDay();
  return ((day + 6) % 7) + 1;
}

function addDaysKey(dateKey: string, days: number): string {
  return dateKeyFromUtc(dateKeyToUtcMs(dateKey) + days * DAY_MS);
}

/** Понедельник недели, в которую попадает локальная дата. */
export function weekStartKey(dateKey: string): string {
  const weekday = isoWeekdayFromDateKey(dateKey);
  return addDaysKey(dateKey, -(weekday - 1));
}

export interface CalendarOptions {
  now?: Date;
  /** Сколько недель строить. По умолчанию 4. */
  weeks?: number;
}

/**
 * Все слоты сетки на N недель, включая уже прошедшие (они нужны календарю,
 * чтобы показать «—», а не «Свободно»).
 *
 * Если в текущей неделе не осталось ни одного слота позже `now + minLead`,
 * сетка начинается со следующего понедельника — иначе первая карточка была бы
 * целиком прошедшей.
 */
export function getCalendarSlots(
  ruleInput: Partial<ContentScheduleRule> = {},
  options: CalendarOptions = {},
): ContentSlot[] {
  const rule = normalizeContentRule(ruleInput);
  const now = options.now ?? new Date();
  const weeks = clampInt(options.weeks, 1, 26, 4);
  const localNow = getZonedParts(now, rule.timezone);
  const threshold = now.getTime() + rule.minLeadHours * 60 * 60 * 1000;
  const { hour, minute } = publishTimeParts(rule.publishTime);

  const buildWeek = (monday: string, weekIndex: number): ContentSlot[] =>
    rule.weekdays.map((weekday) => {
      const localDate = addDaysKey(monday, weekday - 1);
      const startsAt = zonedDateTimeToUtc(localDate, hour, minute, rule.timezone);
      return {
        startsAt: startsAt.toISOString(),
        localDate,
        localTime: rule.publishTime,
        weekday,
        weekStart: monday,
        weekIndex,
        isPast: startsAt.getTime() <= now.getTime(),
        isTooSoon: startsAt.getTime() <= threshold,
      };
    });

  let monday = weekStartKey(localNow.dateKey);
  const currentWeek = buildWeek(monday, 1);
  if (currentWeek.every((slot) => slot.isTooSoon)) {
    monday = addDaysKey(monday, 7);
  }

  const slots: ContentSlot[] = [];
  for (let index = 0; index < weeks; index += 1) {
    slots.push(...buildWeek(addDaysKey(monday, index * 7), index + 1));
  }
  return slots.sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
}

/** Слоты, сгруппированные по неделям: удобно для сетки. */
export function getCalendarWeeks(
  ruleInput: Partial<ContentScheduleRule> = {},
  options: CalendarOptions = {},
): ContentCalendarWeek[] {
  const slots = getCalendarSlots(ruleInput, options);
  const weeks = new Map<string, ContentCalendarWeek>();
  for (const slot of slots) {
    const week = weeks.get(slot.weekStart);
    if (week) {
      week.slots.push(slot);
    } else {
      weeks.set(slot.weekStart, {
        weekStart: slot.weekStart,
        weekIndex: slot.weekIndex,
        slots: [slot],
      });
    }
  }
  return Array.from(weeks.values()).sort(
    (left, right) => dateKeyToUtcMs(left.weekStart) - dateKeyToUtcMs(right.weekStart),
  );
}

/**
 * Ближайшие свободные слоты: не раньше `now + minLead` и не занятые.
 *
 * `occupied` — ISO-инстанты `scheduled_for` из content_items. Сравнение по
 * времени, а не по строке: `2026-11-10T06:00:00Z` и `...06:00:00.000Z` — один
 * слот.
 */
export function getNextAvailableSlots(
  ruleInput: Partial<ContentScheduleRule> = {},
  now: Date = new Date(),
  occupied: Iterable<string> = [],
  limit = 8,
): ContentSlot[] {
  const rule = normalizeContentRule(ruleInput);
  const occupiedMs = new Set<number>();
  for (const value of Array.from(occupied)) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) occupiedMs.add(ms);
  }

  const wanted = clampInt(limit, 1, 100, 8);
  // Берём с запасом: часть слотов может быть занята или слишком близка.
  const weeks = Math.max(4, Math.ceil(wanted / Math.max(1, rule.weekdays.length)) + 2);
  return getCalendarSlots(rule, { now, weeks })
    .filter((slot) => !slot.isTooSoon && !occupiedMs.has(Date.parse(slot.startsAt)))
    .slice(0, wanted);
}

/** Инстант слота для локальной даты: используется импортом MDX. */
export function slotStartForDateKey(
  dateKey: string,
  ruleInput: Partial<ContentScheduleRule> = {},
): string {
  const rule = normalizeContentRule(ruleInput);
  const { hour, minute } = publishTimeParts(rule.publishTime);
  return zonedDateTimeToUtc(dateKey, hour, minute, rule.timezone).toISOString();
}

/** Попадает ли локальная дата в дни правила. */
export function isOnSchedule(
  dateKey: string,
  ruleInput: Partial<ContentScheduleRule> = {},
): boolean {
  const rule = normalizeContentRule(ruleInput);
  return rule.weekdays.includes(isoWeekdayFromDateKey(dateKey));
}

/** Локальная дата `YYYY-MM-DD` из произвольного ISO/date-only значения. */
export function localDateKeyFromValue(value: string, timezone: string): string | null {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return getZonedParts(new Date(ms), timezone).dateKey;
}
