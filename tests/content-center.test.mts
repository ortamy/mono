// Контент-центр без Supabase: fallback из content/blog должен быть полным,
// а не пустым экраном. Это состояние реально на локальной машине и в CI, где
// env не задан; API при этом обязан отвечать 200, а UI — показывать баннер.
//
// Тест не поднимает Next: проверяются данные, слоты и контракт payload.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { getFallbackContentCenterPayload } = await import(
  '../lib/admin/content-center.ts'
);

const NOW = new Date('2026-11-01T00:00:00.000Z');
const payload = await getFallbackContentCenterPayload(NOW);

check('fallback returns ok', payload.ok === true);
check('fallback source is files', payload.source === 'files', payload.source);
check('fallback has a warning', Boolean(payload.warning));
check('four weeks are present', payload.weeks.length === 4, String(payload.weeks.length));
check('each week has two slots', payload.weeks.every((week) => week.slots.length === 2));
check('items are not empty', payload.items.length >= 20, String(payload.items.length));
check(
  'items contain scheduled articles',
  payload.items.some((item) => item.state === 'scheduled'),
);
check(
  'items contain published articles',
  payload.items.some((item) => item.state === 'published'),
);
check(
  'published list is newest first',
  payload.published.every(
    (row, index) => index === 0 || row.publishedAt <= payload.published[index - 1]!.publishedAt,
  ),
);
check('stats count published in the last 30 days', payload.stats.published30d >= 0);
check('nextAt points to a real slot or item', payload.stats.nextAt !== null);
check(
  'off-schedule articles are separated',
  payload.offSchedule.some((item) => item.scheduledFor === '2026-11-09T06:00:00.000Z'),
  String(payload.offSchedule.length),
);
check(
  'all calendar slots are on Tuesday or Thursday',
  payload.weeks.every((week) => week.slots.every((slot) => slot.weekday === 2 || slot.weekday === 4)),
);
check(
  'slots keep the Tbilisi 10:00 instant',
  payload.weeks[0]?.slots[0]?.startsAt.endsWith('T06:00:00.000Z') === true,
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
