// Слоты записи: генератор, валидация времени и защита от «записи без часа».
//
// Это регрессионный тест на фатальную ошибку: до Уровня 1 бот вызывал
// book_appointment(date, service) без времени, и заявка означала «администратор
// позвонит и согласует». Теперь время обязательно, проверяется по сетке, а на
// «хочу записаться» бот отвечает свободными окнами, не зовя модель.
//
// Все даты в тесте фиксированы, «сейчас» передаётся параметром: иначе тест
// зависел бы от дня недели и от часового пояса инстанса.
import {
  DEFAULT_WORKING_HOURS,
  addDays,
  availabilityForHuman,
  availabilityForPrompt,
  clockToMinutes,
  formatClock,
  getAvailableSlots,
  isIsoDate,
  tbilisiNow,
  upcomingSlots,
  weekdayOf,
} from '../lib/booking.ts';
import {
  appointmentFromArgs,
  bookingSlotsReply,
  explicitTimeIn,
  runWidgetAgent,
  serviceGuess,
} from '../lib/widget-agent.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const NOW = new Date('2026-10-27T10:00:00+04:00'); // вторник, 10:00 в Тбилиси
const TUESDAY = '2026-11-03'; // вторник той же недели+1 — весь день впереди
const SUNDAY = '2026-11-01';

// ── 1. Базовые утилиты ─────────────────────────────────────────────────────

check('clock: 10:00 = 600 минут', clockToMinutes('10:00') === 600);
check('clock: 23:59 принимается', clockToMinutes('23:59') === 1439);
check('clock: 24:00 отвергается', clockToMinutes('24:00') === null);
check('clock: «вечер» отвергается', clockToMinutes('вечером') === null);
check('format: 600 → 10:00', formatClock(600) === '10:00');
check('iso: 2026-11-03 корректна', isIsoDate('2026-11-03') === true);
check('iso: 2026-02-31 отвергается', isIsoDate('2026-02-31') === false);
check('iso: «завтра» отвергается', isIsoDate('завтра') === false);
check('addDays: +1 день', addDays('2026-10-31', 1) === '2026-11-01');
check('addDays: переход через месяц', addDays('2026-10-31', 3) === '2026-11-03');
check('weekday: 2026-10-27 — вторник', weekdayOf('2026-10-27') === 2, `got ${weekdayOf('2026-10-27')}`);
check('weekday: 2026-11-01 — воскресенье', weekdayOf(SUNDAY) === 7, `got ${weekdayOf(SUNDAY)}`);

// ── 2. Сетка слотов ─────────────────────────────────────────────────────────

const grid = getAvailableSlots(TUESDAY, DEFAULT_WORKING_HOURS, { now: NOW });
check('сетка: 10:00–17:00 по умолчанию', grid.join(',') === '10:00,11:00,12:00,13:00,14:00,15:00,16:00,17:00', grid.join(','));
check('сетка: закрытие 18:00 не попадает в слоты', !grid.includes('18:00'));
check('сетка: воскресенье пустое', getAvailableSlots(SUNDAY, DEFAULT_WORKING_HOURS, { now: NOW }).length === 0);
check('сетка: прошедшая дата пустая', getAvailableSlots('2026-10-01', DEFAULT_WORKING_HOURS, { now: NOW }).length === 0);
check('сетка: «завтра» пустая', getAvailableSlots('завтра', DEFAULT_WORKING_HOURS, { now: NOW }).length === 0);

const halfHour = getAvailableSlots(TUESDAY, { ...DEFAULT_WORKING_HOURS, stepMinutes: 30 }, { now: NOW });
check('сетка: шаг 30 минут даёт 16 окон', halfHour.length === 16, `len=${halfHour.length}`);
check('сетка: шаг 30 начинается в 10:00', halfHour[0] === '10:00');
check('сетка: шаг 30 заканчивается 17:30', halfHour[15] === '17:30', halfHour[15]);

const taken = getAvailableSlots(TUESDAY, DEFAULT_WORKING_HOURS, {
  now: NOW,
  taken: [{ start: '12:00', end: '13:00' }],
});
check('сетка: занятое окно 12:00 убрано', !taken.includes('12:00'));
check('сетка: соседние окна остались', taken.includes('11:00') && taken.includes('13:00'));

const narrowed = getAvailableSlots(TUESDAY, { start: '09:00', end: '12:00', stepMinutes: 60, days: [1, 2, 3, 4, 5, 6, 7] }, { now: NOW });
check('сетка: свои часы 09:00–12:00', narrowed.join(',') === '09:00,10:00,11:00', narrowed.join(','));

// Сегодня: не предлагаем время, до которого администратор не успеет.
const lateToday = new Date('2026-10-27T15:30:00+04:00');
const todaySlots = getAvailableSlots('2026-10-27', DEFAULT_WORKING_HOURS, { now: lateToday });
check('сегодня: окна раньше 16:30 отброшены', todaySlots.join(',') === '17:00', todaySlots.join(','));

const noLead = getAvailableSlots('2026-10-27', DEFAULT_WORKING_HOURS, { now: lateToday, leadMinutes: 0 });
check('сегодня: без запаса 16:00 снова свободно', noLead.includes('16:00'), noLead.join(','));

// ── 3. Ближайшие дни ───────────────────────────────────────────────────────

const saturday = new Date('2026-10-31T10:00:00+04:00');
const upcoming = upcomingSlots({ count: 3, now: saturday });
check('ближайшие: три дня', upcoming.length === 3, `len=${upcoming.length}`);
check('ближайшие: суббота первая', upcoming[0]?.date === '2026-10-31', upcoming[0]?.date);
check('ближайшие: воскресенье пропущено', !upcoming.some((day) => day.date === SUNDAY));
check('ближайшие: понедельник второй', upcoming[1]?.date === '2026-11-02', upcoming[1]?.date);
check('ближайшие: у дня есть слоты', (upcoming[0]?.slots.length ?? 0) > 0);

check('промпт: ISO-дата и окна одной строкой', availabilityForPrompt([{ date: TUESDAY, slots: ['10:00', '11:00'] }]) === '— 2026-11-03 (вт): 10:00, 11:00', availabilityForPrompt([{ date: TUESDAY, slots: ['10:00', '11:00'] }]));
check('промпт: пустая доступность', availabilityForPrompt([]) === 'Свободных окон нет.');
check(
  'человеку: обрезка до пяти окон',
  availabilityForHuman({ date: TUESDAY, slots: grid }, 'ru', 5) === '03.11 (вт) — 10:00, 11:00, 12:00, 13:00, 14:00, …',
  availabilityForHuman({ date: TUESDAY, slots: grid }, 'ru', 5),
);

// ── 4. Время в сообщении клиента ───────────────────────────────────────────

check('время: «в 12:00»', explicitTimeIn('давайте в 12:00') === '12:00');
check('время: «к 14»', explicitTimeIn('к 14 удобно') === '14:00');
check('время: «на 9 часов»', explicitTimeIn('запишите на 9 часов') === '09:00');
check('время: «на 12.30»', explicitTimeIn('запишите на 12.30') === '12:30');
check('время: дата не считается временем', explicitTimeIn('запишите на 2026-11-03') === '');
check('время: точка без предлога не время', explicitTimeIn('10.28') === '');
check('время: «завтра» не время', explicitTimeIn('запишите на завтра') === '');

// ── 5. Валидация инструмента ───────────────────────────────────────────────

const noTime = appointmentFromArgs({
  name: 'Нино',
  phone: '+995 555 11 22 33',
  date: TUESDAY,
  service: 'чистка',
});
check('инструмент: без времени ошибка', noTime.ok === false && /время/i.test(noTime.error), noTime.ok ? 'accepted' : noTime.error);
check(
  'инструмент: ошибка просит окна',
  noTime.ok === false && /свободные окна/i.test(noTime.error),
);

const freeformTime = appointmentFromArgs({
  name: 'Нино',
  phone: '+995 555 11 22 33',
  date: TUESDAY,
  time: 'вечером',
  service: 'чистка',
});
check('инструмент: «вечером» отвергается', freeformTime.ok === false && /HH:MM/.test(freeformTime.error));

const freeformDate = appointmentFromArgs({
  name: 'Нино',
  phone: '+995 555 11 22 33',
  date: 'завтра',
  time: '12:00',
  service: 'чистка',
});
check('инструмент: «завтра» в дате отвергается', freeformDate.ok === false && /YYYY-MM-DD/.test(freeformDate.error));

const noAvailability = appointmentFromArgs({
  name: 'Нино',
  phone: '+995 555 11 22 33',
  date: TUESDAY,
  time: '12:00',
  service: 'чистка',
});
check('инструмент: без сетки время принимается', noAvailability.ok === true);
if (noAvailability.ok) {
  check('инструмент: дата и время в одной строке', noAvailability.appointment.date === '2026-11-03, 12:00', noAvailability.appointment.date);
  check('инструмент: time сохранён', noAvailability.appointment.time === '12:00');
}

const availability = { days: [{ date: TUESDAY, slots: ['10:00', '11:00', '15:00'] }] };

const busySlot = appointmentFromArgs(
  { name: 'Нино', phone: '+995 555 11 22 33', date: TUESDAY, time: '12:00', service: 'чистка' },
  availability,
);
check('инструмент: занятое время отвергается', busySlot.ok === false && /занято/i.test(busySlot.error));
check(
  'инструмент: в ошибке есть свободные окна',
  busySlot.ok === false && /10:00, 11:00, 15:00/.test(busySlot.error),
  busySlot.ok ? '' : busySlot.error,
);

const wrongDay = appointmentFromArgs(
  { name: 'Нино', phone: '+995 555 11 22 33', date: '2026-11-10', time: '12:00', service: 'чистка' },
  availability,
);
check('инструмент: день вне сетки отвергается', wrongDay.ok === false && /свободного времени нет/i.test(wrongDay.error));

const goodSlot = appointmentFromArgs(
  { name: 'Нино', phone: '+995 555 11 22 33', date: TUESDAY, time: '11:00', service: 'чистка' },
  availability,
);
check('инструмент: слот из сетки принимается', goodSlot.ok === true);

// ── 6. Ответ со слотами ────────────────────────────────────────────────────

const ruReply = bookingSlotsReply('русский', availability, { service: 'чистка' });
check('ответ: спрашивает время', /На какое время/.test(ruReply), ruReply);
check('ответ: называет окна', ruReply.includes('10:00') && ruReply.includes('11:00'));
check('ответ: упоминает услугу', ruReply.includes('чистка'));
check('ответ: просит контакты', /имя и телефон/.test(ruReply));

const withContact = bookingSlotsReply('русский', availability, { hasContact: true });
check('ответ: с контактом не просит телефон', !/имя и телефон/.test(withContact), withContact);

const enReply = bookingSlotsReply('английский', availability);
check('ответ: английский спрашивает время', /What time/.test(enReply), enReply);

const kaReply = bookingSlotsReply('грузинский', availability);
check('ответ: грузинский спрашивает время', /საათზე/.test(kaReply), kaReply);

const emptyReply = bookingSlotsReply('русский', { days: [] });
check('ответ: без окон предлагает телефон', /телефон/.test(emptyReply), emptyReply);

check('услуга угадывается из сообщения', serviceGuess('хочу записаться на чистку') === 'профессиональная чистка');

// ── 7. Агент без модели: «хочу записаться» → слоты ─────────────────────────

let booked = 0;
const baseInput = {
  name: 'Dental House',
  knowledge: 'Чистка — 120 GEL.',
  message: 'Хочу записаться',
  availability,
  mode: 'booking' as const,
  onBookAppointment: async () => {
    booked += 1;
    return { ok: true };
  },
  onTransferToHuman: async () => {},
};

const intentOutcome = await runWidgetAgent(baseInput, 'unused-key');
check('агент: без времени отвечает текстом', intentOutcome.type === 'reply', intentOutcome.type);
check(
  'агент: в ответе есть слоты',
  intentOutcome.type === 'reply' && intentOutcome.reply.includes('10:00'),
  intentOutcome.type === 'reply' ? intentOutcome.reply : '',
);
check('агент: заявка не создана', booked === 0);

// Вторая реплика с временем не должна снова показывать сетку: она уходит в
// модель. Ключа в тесте нет, поэтому теперь приходит вежливая заглушка
// (outageReply), а не исключение: виджет не должен показывать клиенту 500.
const afterTime = await runWidgetAgent(
  { ...baseInput, message: 'давайте в 11:00, меня зовут Нино, телефон +995 555 11 22 33' },
  '',
).catch((error: unknown) => ({ type: 'error' as const, error: String(error) }));
check(
  'агент: с названным временем сетку не показывает',
  afterTime.type === 'reply' && !('ui' in afterTime),
  afterTime.type,
);

// Режим без даты (B2B-заявка) не должен получать клинические слоты, даже если
// доступность передана по ошибке.
const leadOutcome = await runWidgetAgent(
  {
    ...baseInput,
    mode: 'lead',
    message: 'Хочу записаться на созвон',
    onBookAppointment: async () => {
      return { ok: true };
    },
  },
  '',
).catch((error: unknown) => ({ type: 'error' as const, error: String(error) }));
check(
  'агент: lead-режим не показывает слоты',
  leadOutcome.type === 'reply' && !('ui' in leadOutcome),
  leadOutcome.type,
);

// ── 8. Тбилисское «сейчас» ─────────────────────────────────────────────────

const tbilisi = tbilisiNow(new Date('2026-10-27T22:30:00Z')); // 02:30 следующего дня в Тбилиси
check('тбилиси: дата сдвинулась на 28.10', tbilisi.date === '2026-10-28', tbilisi.date);
check('тбилиси: минуты 150', tbilisi.minutes === 150, String(tbilisi.minutes));

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
