/**
 * Тайминги черновика в очереди одобрений: свежесть и окно отправки.
 *
 * Модуль намеренно чистый: без React, без `window`, без сети, и «сейчас»
 * приходит параметром `now` — как в `lib/booking.ts`. Иначе тесты зависели бы
 * от часов машины, а поведение — от часового пояса инстанса.
 *
 * 36 часов — правило интерфейса, а не сервера: `executeAction` не проверяет
 * возраст черновика и не отказывает в отправке. `CRO_STALE_DRAFT_HOURS` = 24 ч
 * (вотчдог) — предупреждение, а не запрет. Поэтому здесь нет «истёк →
 * отклонить»: подпись говорит «срок истёк», решение остаётся за человеком.
 */

/**
 * Часовой пояс клиник — тот же, что у записи и метрик: DST в Грузии нет,
 * смещение постоянное. Параметр `timeZone` в `nextSendWindow` уже есть, чтобы
 * подключить `accounts.timezone`, когда поле появится в аккаунте.
 */
export const DRAFT_TIME_ZONE = 'Asia/Tbilisi';

/** Сколько живёт черновик до «срок истёк» по правилу интерфейса. */
export const DRAFT_TTL_HOURS = 36;

/** С этого возраста черновик считается истекающим (как в вотчдоге). */
export const DRAFT_ENDING_AFTER_HOURS = 24;

const HOUR_MS = 3_600_000;

export type DraftFreshness = {
  state: 'fresh' | 'ending' | 'expired';
  /** Возраст черновика, мс; отрицательного возраста не бывает. */
  ageMs: number;
  /** Сколько осталось до конца срока, мс; отрицательное — срок прошёл. */
  leftMs: number;
};

/**
 * Свежесть черновика. `null` — метку времени не разобрать (payload пришёл
 * строкой из JSONB, строку могли поправить руками): тогда индикатор не
 * рисуется, а карточка остаётся рабочей.
 */
export function draftFreshness(createdAtIso: string, nowMs: number): DraftFreshness | null {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs) || !Number.isFinite(nowMs)) return null;

  const ageMs = Math.max(0, nowMs - createdMs);
  const leftMs = DRAFT_TTL_HOURS * HOUR_MS - ageMs;
  const state =
    leftMs <= 0 ? 'expired' : ageMs >= DRAFT_ENDING_AFTER_HOURS * HOUR_MS ? 'ending' : 'fresh';

  return { state, ageMs, leftMs };
}

/** Часы и минуты из длительности: подпись строит словарь, не этот модуль. */
export function durationParts(ms: number): { hours: number; minutes: number } {
  const absolute = Math.abs(ms);
  return {
    hours: Math.floor(absolute / HOUR_MS),
    minutes: Math.floor((absolute % HOUR_MS) / 60_000),
  };
}

/** «09:00» — часы окна отправки для подписи. */
export function clockLabel(hour: number, minute: number): string {
  const twoDigits = (value: number): string => String(value).padStart(2, '0');
  return `${twoDigits(hour)}:${twoDigits(minute)}`;
}

/** Окно отправки: будни и суббота, 09:00–11:00 по часовому поясу клиники. */
export const SEND_WINDOW_START_MINUTES = 9 * 60;
export const SEND_WINDOW_END_MINUTES = 11 * 60;

/** Дни окна в ISO-нумерации (1 = Пн … 7 = Вс): воскресенье выключено. */
export const SEND_WINDOW_DAYS: number[] = [1, 2, 3, 4, 5, 6];

export type SendWindow = {
  /** `open` — окно идёт прямо сейчас, `upcoming` — впереди. */
  state: 'open' | 'upcoming';
  /** 0 — сегодня, 1 — завтра, 2 и больше — через N дней. */
  dayOffset: number;
  hour: number;
  minute: number;
};

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Форматтеры кэшируются: `Intl.DateTimeFormat` дорогой, а тик — раз в минуту. */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  });
  formatters.set(timeZone, formatter);
  return formatter;
}

type WallClock = { hour: number; minute: number; weekdayIndex: number };

/** Настенное время в целевом поясе: 0 = понедельник … 6 = воскресенье. */
function wallClock(nowMs: number, timeZone: string): WallClock {
  const parts = formatterFor(timeZone).formatToParts(new Date(nowMs));
  const read = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  const weekdayIndex = WEEKDAY_LABELS.indexOf(read('weekday'));

  return {
    hour: Number(read('hour')),
    minute: Number(read('minute')),
    weekdayIndex: weekdayIndex === -1 ? 0 : weekdayIndex,
  };
}

/**
 * Ближайшее окно отправки. Сознательно не возвращает момент времени: панели
 * нужны «открыто сейчас?» и через сколько дней — обе величины считаются по
 * настенным часам пояса, без перевода в UTC. Так нет ни DST-арифметики, ни
 * зависимости от часового пояса браузера.
 */
export function nextSendWindow(nowMs: number, timeZone: string = DRAFT_TIME_ZONE): SendWindow | null {
  if (!Number.isFinite(nowMs)) return null;

  const wall = wallClock(nowMs, timeZone);
  const minutes = wall.hour * 60 + wall.minute;
  const isoWeekday = wall.weekdayIndex + 1;
  const businessDay = SEND_WINDOW_DAYS.includes(isoWeekday);

  if (businessDay && minutes >= SEND_WINDOW_START_MINUTES && minutes < SEND_WINDOW_END_MINUTES) {
    return { state: 'open', dayOffset: 0, hour: 9, minute: 0 };
  }
  if (businessDay && minutes < SEND_WINDOW_START_MINUTES) {
    return { state: 'upcoming', dayOffset: 0, hour: 9, minute: 0 };
  }

  // Сегодняшнее окно уже прошло (или сегодня выходной): идём вперёд до
  // ближайшего рабочего дня. Семь шагов хватает на любой календарь.
  for (let offset = 1; offset <= 7; offset += 1) {
    const weekday = (wall.weekdayIndex + offset) % 7;
    if (SEND_WINDOW_DAYS.includes(weekday + 1)) {
      return { state: 'upcoming', dayOffset: offset, hour: 9, minute: 0 };
    }
  }

  return null;
}
