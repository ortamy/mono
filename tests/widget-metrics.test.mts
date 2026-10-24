// Счётчик активности виджета: то, что потом уходит клинике в ежедневной сводке.
import {
  recordWidgetEvent,
  summaryText,
  tbilisiDateKey,
  widgetStats,
  widgetTotals,
} from '../lib/widget-metrics.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

// Уникальный ключ на прогон: счётчики хранятся в файле и переживают перезапуск,
// поэтому фиксированный ключ делал бы тест неидемпотентным — второй запуск видел
// бы накопленные значения с первого.
const RUN = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
const KEY = `sk_test_metrics_${RUN}`;
const OTHER = `sk_test_other_${RUN}`;

// 1. События складываются в нужные счётчики и не путаются между ключами.
recordWidgetEvent(KEY, 'open');
recordWidgetEvent(KEY, 'open');
recordWidgetEvent(KEY, 'message');
recordWidgetEvent(KEY, 'lead');
recordWidgetEvent(OTHER, 'message');

const row = widgetStats().find((item) => item.apiKey === KEY);
check('open counted', row?.open === 2, `open=${row?.open}`);
check('message counted', row?.message === 1, `message=${row?.message}`);
check('lead counted', row?.lead === 1, `lead=${row?.lead}`);
check(
  'keys are kept apart',
  widgetStats().find((item) => item.apiKey === OTHER)?.message === 1,
);

// 2. Итоги — сумма по всем ключам (в сводке клинике нужна общая цифра).
const totals = widgetTotals();
check('totals are not zero', totals.open > 0 && totals.message > 1 && totals.lead > 0);
check(
  'totals equal sum of rows',
  totals.message ===
    widgetStats().reduce((acc, item) => acc + item.message, 0),
);

// 3. Пустой ключ не создаёт «фантомного» клиента в сводке.
const before = widgetStats().length;
recordWidgetEvent('', 'open');
check('empty key ignored', widgetStats().length === before);

// 4. Дата считается по Тбилиси: сводка должна приходить «сегодня» по клинике,
//    а не по UTC, иначе вечерние заявки попадут в чужой день.
const dateKey = tbilisiDateKey(new Date('2026-10-23T21:30:00Z'));
check('date key format', /^\d{4}-\d{2}-\d{2}$/.test(dateKey), dateKey);
check('tbilisi is ahead of utc', dateKey === '2026-10-24', dateKey);

// 5. Текст сводки: подставляет понятное имя клиента и реальные цифры.
const text = summaryText('2026-10-24', { [KEY]: 'Dental House' });
check('summary has date', text.includes('2026-10-24'));
check('summary uses client name', text.includes('Dental House'));
check('summary has totals line', /Итого: \d+ открытий, \d+ сообщений, \d+ заявок\./.test(text));
check('summary does not leak raw key when name known', !text.includes(KEY));

// 6. Сводка «активности не было» — отдельный корректный текст, без цифр-нулей.
const emptyText = summaryText('2026-10-25', {});
check('empty summary is still a message', emptyText.includes('Сводка виджета'));

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
