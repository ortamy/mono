// Шаг 9: реальные брони и защита от двойного бронирования.
//
// Тест работает на файловом store (Supabase выключен), проверяет UTC-конверсию
// Тбилиси, конфликт пересечения, освобождение после отмены и ICS-экспорт.
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const STORE = join(process.cwd(), `tmp-bookings-test-${process.pid}.json`);
const ICS_DIR = join(process.cwd(), `tmp-bookings-ics-${process.pid}`);
process.env.MONO_BOOKINGS_STORE = STORE;
process.env.MONO_BOOKINGS_ICS_DIR = ICS_DIR;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { bookingOwnerKey, cancelBooking, createBooking, listActiveBookings, takenByDateFromBookings } =
  await import('../lib/bookings.ts');
const { bookingStartEnd, tbilisiLocalParts } = await import('../lib/booking.ts');
const { bookingToIcs, exportBookingIcs } = await import('../lib/integrations/calendar.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

try {
  const interval = bookingStartEnd('2026-11-05', '10:00', 60);
  check('interval built', Boolean(interval));
  check('Tbilisi 10:00 = 06:00Z', interval?.startTime === '2026-11-05T06:00:00.000Z', String(interval?.startTime));
  check('end is +60m', interval?.endTime === '2026-11-05T07:00:00.000Z', String(interval?.endTime));
  check('local parts round-trip', tbilisiLocalParts(interval!.startTime)?.time === '10:00');

  const owner = bookingOwnerKey({ apiKey: 'sk_demo_dental' });
  const other = bookingOwnerKey({ accountId: '11111111-1111-1111-1111-111111111111' });
  check('owner key hashed for pilot', /^pilot:[a-f0-9]{24}$/.test(owner), owner);
  check('owner key account', other.startsWith('account:'), other);

  const first = await createBooking({
    ownerKey: owner,
    clientName: 'Dental House',
    phone: '+995 555 11 22 33',
    service: 'чистка',
    startTime: interval!.startTime,
    endTime: interval!.endTime,
  });
  check('first booking created', first.ok === true);
  if (!first.ok) throw new Error(first.error);
  check('booking status confirmed', first.booking.status === 'confirmed');

  const same = await createBooking({
    ownerKey: owner,
    clientName: 'Dental House',
    phone: '+995 555 44 55 66',
    service: 'чистка',
    startTime: interval!.startTime,
    endTime: interval!.endTime,
  });
  check('same slot rejected', same.ok === false && same.error === 'slot_taken');

  const overlap = await createBooking({
    ownerKey: owner,
    clientName: 'Dental House',
    phone: '+995 555 44 55 66',
    service: 'чистка',
    startTime: '2026-11-05T06:30:00.000Z',
    endTime: '2026-11-05T07:30:00.000Z',
  });
  check('overlap rejected', overlap.ok === false && overlap.error === 'slot_taken');

  const differentOwner = await createBooking({
    ownerKey: other,
    clientName: 'Other',
    phone: '+995 555 44 55 66',
    service: 'чистка',
    startTime: interval!.startTime,
    endTime: interval!.endTime,
  });
  check('different owner can take same time', differentOwner.ok === true);

  const active = await listActiveBookings(owner, '2026-11-01T00:00:00.000Z', '2026-11-08T00:00:00.000Z');
  check('active list has one', active.length === 1, String(active.length));
  const ranges = takenByDateFromBookings(active);
  check('taken range for local date', ranges['2026-11-05']?.[0]?.start === '10:00');
  check('taken range end', ranges['2026-11-05']?.[0]?.end === '11:00');

  const ics = bookingToIcs(first.booking);
  check('ICS has DTSTART', ics.includes('DTSTART:20261105T060000Z'));
  check('ICS has confirmed status', ics.includes('STATUS:CONFIRMED'));
  const file = await exportBookingIcs(first.booking);
  check('ICS file written', readFileSync(file, 'utf8').includes('BEGIN:VEVENT'));

  await cancelBooking(first.booking.id);
  const afterCancel = await listActiveBookings(owner, '2026-11-01T00:00:00.000Z', '2026-11-08T00:00:00.000Z');
  check('cancelled booking disappears', afterCancel.length === 0, String(afterCancel.length));

  const rebooked = await createBooking({
    ownerKey: owner,
    clientName: 'Dental House',
    phone: '+995 555 44 55 66',
    service: 'чистка',
    startTime: interval!.startTime,
    endTime: interval!.endTime,
  });
  check('cancelled slot can be rebooked', rebooked.ok === true);

  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/024_bookings.sql'), 'utf8');
  check('migration creates bookings', /create table if not exists public\.bookings/i.test(sql));
  check('migration has unique active slot', /bookings_active_slot_uidx/i.test(sql));
  check('migration enables RLS', /enable row level security/i.test(sql));
} finally {
  rmSync(STORE, { force: true });
  rmSync(ICS_DIR, { recursive: true, force: true });
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
