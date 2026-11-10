// Движок слотов Контент-центра: чистые даты, без сети, без Supabase.
//
// Все ожидания завязаны на реальные даты, а не на «сегодня»: иначе тест
// сломается в понедельник. Тбилиси — UTC+4, поэтому 10:00 локально — это
// 06:00 UTC; это же проверяет, что мы не путаем локальное время с UTC.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const {
  getCalendarWeeks,
  getNextAvailableSlots,
  getZonedParts,
  getTimeZoneOffsetMinutes,
  isOnSchedule,
  normalizeContentRule,
  slotStartForDateKey,
  zonedDateTimeToUtc,
} = await import('../lib/content/schedule.ts');

/* -------------------------------------------------------------------------- */
/* 1. Локальное время и UTC                                                   */
/* -------------------------------------------------------------------------- */

const TBILISI_10 = zonedDateTimeToUtc('2026-11-10', 10, 0, 'Asia/Tbilisi');
check(
  '10:00 Tbilisi is 06:00 UTC',
  TBILISI_10.toISOString() === '2026-11-10T06:00:00.000Z',
  TBILISI_10.toISOString(),
);
check(
  'Tbilisi offset is +240 minutes',
  getTimeZoneOffsetMinutes(new Date('2026-11-10T06:00:00.000Z'), 'Asia/Tbilisi') === 240,
);
check(
  'local parts keep the Tbilisi calendar day',
  getZonedParts(new Date('2026-11-10T06:00:00.000Z'), 'Asia/Tbilisi').dateKey === '2026-11-10',
);
check(
  'slot for a date uses the rule publish time',
  slotStartForDateKey('2026-11-10') === '2026-11-10T06:00:00.000Z',
  slotStartForDateKey('2026-11-10'),
);
check('Tuesday is on the default schedule', isOnSchedule('2026-11-10'));
check('Monday is not on the default schedule', !isOnSchedule('2026-11-09'));

/* -------------------------------------------------------------------------- */
/* 2. Сетка на 4 недели                                                       */
/* -------------------------------------------------------------------------- */

// Понедельник 9 ноября 2026, 09:00 Тбилиси. Оба слота недели ещё впереди.
const MONDAY_9AM = new Date('2026-11-09T05:00:00.000Z');
const weeks = getCalendarWeeks({}, { now: MONDAY_9AM });

check('four weeks are built', weeks.length === 4, String(weeks.length));
check(
  'first week starts on Monday',
  weeks[0]?.weekStart === '2026-11-09',
  weeks[0]?.weekStart,
);
check(
  'each week has Tuesday and Thursday',
  weeks.every((week) => week.slots.length === 2) && weeks[0]?.slots[0]?.weekday === 2,
);
check(
  'first slot is Tuesday 10:00 Tbilisi',
  weeks[0]?.slots[0]?.startsAt === '2026-11-10T06:00:00.000Z',
  weeks[0]?.slots[0]?.startsAt,
);
check(
  'last slot is Thursday of the fourth week',
  weeks[3]?.slots[1]?.startsAt === '2026-12-03T06:00:00.000Z',
  weeks[3]?.slots[1]?.startsAt,
);
check(
  'slots are ascending inside a week',
  weeks.every(
    (week) =>
      Date.parse(week.slots[0]!.startsAt) < Date.parse(week.slots[1]!.startsAt),
  ),
);

/* -------------------------------------------------------------------------- */
/* 3. getNextAvailableSlots                                                   */
/* -------------------------------------------------------------------------- */

const mondaySlots = getNextAvailableSlots({ minLeadHours: 0 }, MONDAY_9AM, [], 8);
check('eight available slots requested', mondaySlots.length === 8, String(mondaySlots.length));
check(
  'first available is the nearest Tuesday',
  mondaySlots[0]?.startsAt === '2026-11-10T06:00:00.000Z',
  mondaySlots[0]?.startsAt,
);
check(
  'eighth available is Thursday of week four',
  mondaySlots[7]?.startsAt === '2026-12-03T06:00:00.000Z',
  mondaySlots[7]?.startsAt,
);

// Вторник 10 ноября, 11:00 Тбилиси: вторник уже прошёл, ближайший — четверг.
const TUESDAY_11AM = new Date('2026-11-10T07:00:00.000Z');
const afterTuesday = getNextAvailableSlots({ minLeadHours: 0 }, TUESDAY_11AM, [], 3);
check(
  'past Tuesday is skipped',
  afterTuesday[0]?.startsAt === '2026-11-12T06:00:00.000Z',
  afterTuesday[0]?.startsAt,
);

// Четверг 12 ноября, 11:00: в текущей неделе слотов больше нет — сетка
// начинается со следующего понедельника, а не показывает пустую карточку.
const THURSDAY_11AM = new Date('2026-11-12T07:00:00.000Z');
const nextWeek = getCalendarWeeks({}, { now: THURSDAY_11AM });
check(
  'after the last slot the grid starts next Monday',
  nextWeek[0]?.weekStart === '2026-11-16',
  nextWeek[0]?.weekStart,
);
check(
  'next available after Thursday is next Tuesday',
  getNextAvailableSlots({ minLeadHours: 0 }, THURSDAY_11AM, [], 1)[0]?.startsAt ===
    '2026-11-17T06:00:00.000Z',
);

/* -------------------------------------------------------------------------- */
/* 4. Занятые слоты и minLead                                                 */
/* -------------------------------------------------------------------------- */

const occupied = getNextAvailableSlots(
  { minLeadHours: 0 },
  MONDAY_9AM,
  ['2026-11-10T06:00:00.000Z'],
  2,
);
check(
  'occupied slot is skipped',
  occupied[0]?.startsAt === '2026-11-12T06:00:00.000Z',
  occupied[0]?.startsAt,
);

// Вторник 09:00: до 10:00 всего час, а minLead по умолчанию 6 часов.
const tuesdayMorning = getNextAvailableSlots({}, new Date('2026-11-10T05:00:00.000Z'), [], 1);
check(
  'minLead skips a slot that is too close',
  tuesdayMorning[0]?.startsAt === '2026-11-12T06:00:00.000Z',
  tuesdayMorning[0]?.startsAt,
);

/* -------------------------------------------------------------------------- */
/* 5. Правило и защита от мусора                                              */
/* -------------------------------------------------------------------------- */

const custom = getCalendarWeeks(
  { weekdays: [1, 3, 5], publishTime: '09:30', minLeadHours: 0 },
  { now: MONDAY_9AM, weeks: 2 },
);
check(
  'custom weekdays are respected',
  custom[0]?.slots.map((slot) => slot.weekday).join(',') === '1,3,5',
  custom[0]?.slots.map((slot) => slot.weekday).join(','),
);
check(
  'custom publish time is respected',
  custom[0]?.slots[0]?.localTime === '09:30',
  custom[0]?.slots[0]?.localTime,
);

const sanitized = normalizeContentRule({
  weekdays: [0, 8, 2, 2, 4],
  publishTime: '25:99',
  minLeadHours: -5,
  maxPerWeek: 99,
});
check(
  'invalid weekdays are dropped and deduplicated',
  sanitized.weekdays.join(',') === '2,4',
  sanitized.weekdays.join(','),
);
check('invalid publish time falls back to 10:00', sanitized.publishTime === '10:00');
check('negative lead is clamped to zero', sanitized.minLeadHours === 0);
check('maxPerWeek is clamped', sanitized.maxPerWeek === 14);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
