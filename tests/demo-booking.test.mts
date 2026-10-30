// Брони отеля и ресторана: новые демо-ниши и валидация аргументов инструментов.
//
// Проверяем три вещи, которые легко сломать правкой JSON или схемы tools:
//   1. конфиги hotel/restaurant пригодны для страницы и для базы знаний бота;
//   2. book_room/book_table получают канонические аргументы (ISO-дата, HH:MM,
//      число гостей), а мусор возвращают модели ошибкой, а не бронью;
//   3. новые режимы попадают в реестр пилотных клиентов и нормализацию mode.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeWidgetMode } from '../lib/widget-config.ts';
import { getPilotClient } from '../lib/pilot-clients.ts';
import { resolveWidgetRoute } from '../lib/widget-route.ts';
import { roomBookingFromArgs, tableBookingFromArgs } from '../lib/widget-agent.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

type DemoCard = { title: string; desc: string; price: string; meta?: string; group?: string };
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

// ── 1. Конфиги новых ниш ────────────────────────────────────────────────────

const hotel = loadDemo('hotel');
const restaurant = loadDemo('restaurant');

check('hotel has niche', hotel.niche === 'hotel');
check('hotel has brand', Boolean(hotel.brand?.trim()));
check('hotel has rooms', (hotel.cards ?? []).length >= 3, `cards=${hotel.cards?.length ?? 0}`);
check(
  'hotel rooms are priced in GEL',
  (hotel.cards ?? []).every((card) => card.price.includes('GEL')),
  (hotel.cards ?? []).map((card) => card.price).join(' | '),
);
check(
  'hotel mentions breakfast and parking',
  (hotel.advantages ?? []).some((item) => /завтрак/i.test(item)) &&
    (hotel.advantages ?? []).some((item) => /парков/i.test(item)),
);
check('hotel knowledge has prices', /GEL/.test(hotel.knowledge ?? ''));
check('hotel has quick replies', (hotel.quickReplies ?? []).length > 0);
check('hotel key is demo', hotel.api_key === 'sk_demo_hotel');

check('restaurant has niche', restaurant.niche === 'restaurant');
check('restaurant has menu', (restaurant.cards ?? []).length >= 5, `cards=${restaurant.cards?.length ?? 0}`);
check(
  'restaurant has wine card group',
  (restaurant.cards ?? []).some((card) => card.group === 'Винная карта'),
);
check(
  'restaurant has food group',
  (restaurant.cards ?? []).some((card) => card.group === 'Кухня'),
);
check(
  'restaurant cards are priced in GEL',
  (restaurant.cards ?? []).every((card) => card.price.includes('GEL')),
);
check(
  'restaurant mentions veranda',
  (restaurant.advantages ?? []).some((item) => /веранд/i.test(item)) ||
    /веранд/i.test(restaurant.knowledge ?? ''),
);
check('restaurant knowledge has prices', /GEL/.test(restaurant.knowledge ?? ''));
check('restaurant key is demo', restaurant.api_key === 'sk_demo_restaurant');

check('hotel has phone and hours', Boolean(hotel.phone?.trim() && hotel.hours?.trim()));
check('restaurant has phone and hours', Boolean(restaurant.phone?.trim() && restaurant.hours?.trim()));

// Новые демо — отдельные страницы в формате Dental House, а на витрине /demo
// остались только живые AI-демо: блок «Демо по нишам» удалён.
const hotelPagePath = join(process.cwd(), 'app', 'demo', 'hotel', 'page.tsx');
const restaurantPagePath = join(process.cwd(), 'app', 'demo', 'restaurant', 'page.tsx');
check('hotel has dedicated demo page', existsSync(hotelPagePath));
check('restaurant has dedicated demo page', existsSync(restaurantPagePath));

const hotelPage = readFileSync(hotelPagePath, 'utf8');
check('hotel demo renders rooms from JSON', hotelPage.includes('demo.cards.map'));
check('hotel demo opens concierge', hotelPage.includes('OpenConciergeButton'));
// Виджет подключается общим layout по URL: страница не должна монтировать его
// сама, иначе при мягкой навигации остаётся ключ другого клиента.
check('hotel demo leaves the widget to the global layout', !hotelPage.includes('WidgetLauncher'));
check('hotel route resolves its own widget key', resolveWidgetRoute('/demo/hotel')?.apiKey === hotel.api_key);

const restaurantPage = readFileSync(restaurantPagePath, 'utf8');
check('restaurant demo renders menu from JSON', restaurantPage.includes('demo.cards'));
check('restaurant demo opens concierge', restaurantPage.includes('OpenConciergeButton'));
check('restaurant demo leaves the widget to the global layout', !restaurantPage.includes('WidgetLauncher'));
check(
  'restaurant route resolves its own widget key',
  resolveWidgetRoute('/demo/restaurant')?.apiKey === restaurant.api_key,
);

const nichePage = readFileSync(join(process.cwd(), 'app', 'demo', '[niche]', 'page.tsx'), 'utf8');
check('niche templates no longer generate hotel', !nichePage.includes("{ niche: 'hotel' }"));

const demoHub = readFileSync(join(process.cwd(), 'app', 'demo', 'page.tsx'), 'utf8');
check('demo hub features hotel as live demo', demoHub.includes("href: '/demo/hotel'"));
check('demo hub features restaurant as live demo', demoHub.includes("href: '/demo/restaurant'"));
check(
  'demo hub has no niche section',
  !demoHub.includes('id="niche-demos"') && !demoHub.includes('nicheTemplates'),
);

// ── 2. Валидация аргументов инструментов ───────────────────────────────────

const hotelPilot = getPilotClient('sk_demo_hotel');
const restaurantPilot = getPilotClient('sk_demo_restaurant');

check('hotel pilot is registered', hotelPilot !== null);
check('hotel pilot uses hotel mode', hotelPilot?.mode === 'hotel', `mode=${hotelPilot?.mode}`);
check('hotel pilot is demo', hotelPilot?.demo === true);
check('restaurant pilot is registered', restaurantPilot !== null);
check('restaurant pilot uses restaurant mode', restaurantPilot?.mode === 'restaurant', `mode=${restaurantPilot?.mode}`);

// book_room: нормальный случай и приведение «2 гостя» к числу.
const room = roomBookingFromArgs({
  check_in_date: '2026-10-28',
  check_out_date: '2026-10-30',
  guests: '2 гостя',
  phone: '+995 555 12 34 56',
});
check('room booking is accepted', room.ok === true);
if (room.ok) {
  check('room booking keeps date range', room.appointment.date === 'заезд 2026-10-28, выезд 2026-10-30', room.appointment.date);
  check('room booking keeps guests', room.appointment.service === '2', room.appointment.service);
  check('room booking keeps phone', room.appointment.phone === '+995 555 12 34 56');
}

// Дата из русской записи тоже принимается: модель иногда отвечает 28.10.2026.
const dotted = roomBookingFromArgs({
  check_in_date: '28.10.2026',
  check_out_date: '30.10.2026',
  guests: '2',
  phone: '555123456',
});
check('room booking accepts dotted dates', dotted.ok && dotted.appointment.date === 'заезд 2026-10-28, выезд 2026-10-30');

// Ошибки возвращаются модели текстом, а не бронью.
const roomMissing = roomBookingFromArgs({ check_in_date: '2026-10-28', guests: '2', phone: '555123456' });
check('room booking asks checkout', roomMissing.ok === false && roomMissing.error.includes('дата выезда'));

const roomBackwards = roomBookingFromArgs({
  check_in_date: '2026-10-30',
  check_out_date: '2026-10-28',
  guests: '2',
  phone: '555123456',
});
check('room booking rejects backwards dates', roomBackwards.ok === false && /позже/.test(roomBackwards.error));

const roomFreeform = roomBookingFromArgs({
  check_in_date: 'завтра',
  check_out_date: 'послезавтра',
  guests: '2',
  phone: '555123456',
});
check('room booking rejects freeform dates', roomFreeform.ok === false && /YYYY-MM-DD/.test(roomFreeform.error));

const roomPhone = roomBookingFromArgs({
  check_in_date: '2026-10-28',
  check_out_date: '2026-10-30',
  guests: '2',
  phone: '12',
});
check('room booking rejects short phone', roomPhone.ok === false && /Телефон/.test(roomPhone.error));

// book_table: время приводится к HH:MM, имя обязательно.
const table = tableBookingFromArgs({
  date: '2026-10-28',
  time: '19.30',
  guests: '3 гостя',
  name: 'Нино',
  phone: '+995 555 12 34 56',
});
check('table booking is accepted', table.ok === true);
if (table.ok) {
  check('table booking normalizes time', table.appointment.date === '2026-10-28, 19:30', table.appointment.date);
  check('table booking keeps guests', table.appointment.service === '3', table.appointment.service);
  check('table booking keeps name', table.appointment.name === 'Нино');
}

const tableName = tableBookingFromArgs({
  date: '2026-10-28',
  time: '19:30',
  guests: '3',
  phone: '555123456',
});
check('table booking asks name', tableName.ok === false && tableName.error.includes('имя'));

const tableTime = tableBookingFromArgs({
  date: '2026-10-28',
  time: 'вечером',
  guests: '3',
  name: 'Нино',
  phone: '555123456',
});
check('table booking rejects freeform time', tableTime.ok === false && /HH:MM/.test(tableTime.error));

// ── 3. Нормализация режима ─────────────────────────────────────────────────

check('mode keeps hotel', normalizeWidgetMode('hotel') === 'hotel');
check('mode keeps restaurant', normalizeWidgetMode('restaurant') === 'restaurant');
check('mode keeps lead', normalizeWidgetMode('lead') === 'lead');
check('mode falls back to booking', normalizeWidgetMode('nonsense') === 'booking');

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
