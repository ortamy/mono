// Сервисные демо: салон красоты, автосервис и винодельня.
//
// Проверяем конфиги, привязку демо-ключей и валидацию универсальных
// инструментов book_slot/request_quote: дата, время, гости и телефон должны
// приходить в каноническом виде, а мусор — возвращаться модели ошибкой.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeWidgetMode } from '../lib/widget-config.ts';
import { getPilotClient } from '../lib/pilot-clients.ts';
import { resolveWidgetRoute } from '../lib/widget-route.ts';
import { quoteFromArgs, slotBookingFromArgs } from '../lib/widget-agent.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

type DemoCard = { title: string; desc: string; price: string; meta?: string };
type DemoConfig = {
  niche: string;
  brand?: string;
  phone?: string;
  hours?: string;
  cards?: DemoCard[];
  advantages?: string[];
  quickReplies?: string[];
  api_key?: string;
  knowledge?: string;
};

const loadDemo = (niche: string): DemoConfig =>
  JSON.parse(readFileSync(join(process.cwd(), 'content', 'demos', `${niche}.json`), 'utf8')) as DemoConfig;

const beauty = loadDemo('beauty');
const auto = loadDemo('auto');
const winery = loadDemo('winery');

// ── 1. Конфиги ─────────────────────────────────────────────────────────────

for (const [label, demo, key] of [
  ['beauty', beauty, 'sk_demo_beauty'],
  ['auto', auto, 'sk_demo_auto'],
  ['winery', winery, 'sk_demo_winery'],
] as const) {
  check(`${label} has brand`, Boolean(demo.brand?.trim()));
  check(`${label} has phone and hours`, Boolean(demo.phone?.trim() && demo.hours?.trim()));
  check(`${label} has 4+ cards`, (demo.cards ?? []).length >= 4, `cards=${demo.cards?.length ?? 0}`);
  check(
    `${label} cards are priced in GEL`,
    (demo.cards ?? []).every((card) => card.price.includes('GEL')),
  );
  check(`${label} knowledge has prices`, /GEL/.test(demo.knowledge ?? ''));
  check(`${label} has quick replies`, (demo.quickReplies ?? []).length > 0);
  check(`${label} has demo key`, demo.api_key === key);
}

check('beauty is a salon', beauty.niche === 'beauty');
check('auto is a service', auto.niche === 'auto');
check('winery is a winery', winery.niche === 'winery');

// ── 2. Пилоты и режимы ─────────────────────────────────────────────────────

const beautyPilot = getPilotClient('sk_demo_beauty');
const autoPilot = getPilotClient('sk_demo_auto');
const wineryPilot = getPilotClient('sk_demo_winery');

check('beauty pilot is registered', beautyPilot !== null);
check('beauty pilot uses beauty mode', beautyPilot?.mode === 'beauty', `mode=${beautyPilot?.mode}`);
check('auto pilot uses auto mode', autoPilot?.mode === 'auto', `mode=${autoPilot?.mode}`);
check('winery pilot uses winery mode', wineryPilot?.mode === 'winery', `mode=${wineryPilot?.mode}`);
check('new pilots are demo', beautyPilot?.demo === true && autoPilot?.demo === true && wineryPilot?.demo === true);

check('mode keeps beauty', normalizeWidgetMode('beauty') === 'beauty');
check('mode keeps auto', normalizeWidgetMode('auto') === 'auto');
check('mode keeps winery', normalizeWidgetMode('winery') === 'winery');

// ── 3. book_slot ───────────────────────────────────────────────────────────

const slot = slotBookingFromArgs({
  service: 'Маникюр с покрытием',
  date: '2026-10-28',
  time: '18:00',
  name: 'Анна',
  phone: '+995 555 12 34 56',
  resource: 'Анна',
});
check('slot booking is accepted', slot.ok === true);
if (slot.ok) {
  check('slot keeps date and time', slot.appointment.date === '2026-10-28, 18:00', slot.appointment.date);
  check('slot keeps service', slot.appointment.service.includes('Маникюр'), slot.appointment.service);
  check('slot keeps resource', slot.appointment.service.includes('Анна'), slot.appointment.service);
  check('slot keeps name', slot.appointment.name === 'Анна');
}

const winerySlot = slotBookingFromArgs({
  service: 'Кахетинская программа',
  date: '2026-11-01',
  time: '14:00',
  name: 'Нино',
  phone: '555123456',
  guests: '4',
  notes: 'английский, трансфер',
});
check('winery slot is accepted', winerySlot.ok === true);
if (winerySlot.ok) {
  check(
    'winery slot composes guests and notes',
    winerySlot.appointment.service.includes('4 гостя') &&
      winerySlot.appointment.service.includes('английский'),
    winerySlot.appointment.service,
  );
}

const slotMissing = slotBookingFromArgs({ service: 'Стрижка', date: '2026-10-28', name: 'Ира', phone: '555123456' });
check('slot asks time', slotMissing.ok === false && slotMissing.error.includes('время'));

const slotDate = slotBookingFromArgs({
  service: 'Стрижка',
  date: 'завтра',
  time: '12:00',
  name: 'Ира',
  phone: '555123456',
});
check('slot rejects freeform date', slotDate.ok === false && /YYYY-MM-DD/.test(slotDate.error));

const slotTime = slotBookingFromArgs({
  service: 'Стрижка',
  date: '2026-10-28',
  time: 'вечером',
  name: 'Ира',
  phone: '555123456',
});
check('slot rejects freeform time', slotTime.ok === false && /HH:MM/.test(slotTime.error));

const slotGuests = slotBookingFromArgs({
  service: 'Дегустация',
  date: '2026-10-28',
  time: '12:00',
  name: 'Ира',
  phone: '555123456',
  guests: 'двое',
});
check('slot rejects non-numeric guests', slotGuests.ok === false && /Число гостей/.test(slotGuests.error));

const slotPhone = slotBookingFromArgs({
  service: 'Стрижка',
  date: '2026-10-28',
  time: '12:00',
  name: 'Ира',
  phone: '12',
});
check('slot rejects short phone', slotPhone.ok === false && /Телефон/.test(slotPhone.error));

// ── 4. request_quote ───────────────────────────────────────────────────────

const quote = quoteFromArgs({
  service: 'ТО по регламенту',
  details: 'Hyundai Tucson 2019, 60 000 км',
  phone: '+995 555 12 34 56',
});
check('quote is accepted', quote.ok === true);
if (quote.ok) {
  check('quote has no date', quote.appointment.date === '');
  check('quote stores details', quote.appointment.service.includes('Hyundai Tucson'), quote.appointment.service);
}

const quoteMissing = quoteFromArgs({ service: 'ТО', phone: '555123456' });
check('quote asks details', quoteMissing.ok === false && quoteMissing.error.includes('детали'));

const quotePhone = quoteFromArgs({ service: 'ТО', details: 'Tucson 2019', phone: '1' });
check('quote rejects short phone', quotePhone.ok === false && /Телефон/.test(quotePhone.error));

// ── 5. Страницы, витрина и карточка ───────────────────────────────────────

for (const [label, href] of [
  ['beauty', '/demo/beauty'],
  ['auto', '/demo/auto'],
  ['winery', '/demo/winery'],
] as const) {
  const path = join(process.cwd(), 'app', 'demo', label, 'page.tsx');
  check(`${label} demo page exists`, existsSync(path));
  const page = readFileSync(path, 'utf8');
  check(`${label} demo opens concierge`, page.includes('OpenConciergeButton'));
  // Виджет больше не монтируется страницей: он живёт в общем layout и берёт
  // ключ по URL (lib/widget-route.ts), иначе контекст демо протекал на студию.
  check(`${label} demo leaves the widget to the global layout`, !page.includes('WidgetLauncher'));
  check(
    `${label} demo route resolves its own widget key`,
    resolveWidgetRoute(`/demo/${label}`)?.apiKey === loadDemo(label).api_key,
  );
  check(`${label} demo is noindex`, page.includes('index: false'));
  const hub = readFileSync(join(process.cwd(), 'app', 'demo', 'page.tsx'), 'utf8');
  check(`${label} is on the demo hub`, hub.includes(`href: '${href}'`));
}

const widgetJs = readFileSync(join(process.cwd(), 'public', 'widget.js'), 'utf8');
check('widget has beauty card labels', widgetJs.includes("beautyCardTitle: 'Запись оформлена'"));
check('widget has auto card labels', widgetJs.includes("autoCardTitle: 'Заявка оформлена'"));
check('widget has winery card labels', widgetJs.includes("wineryCardTitle: 'Дегустация забронирована'"));

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
