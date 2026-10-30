// Шаг 4: reference и идемпотентность брони.
//
// Проверяем чистые функции кода и файловый стор (без Supabase): повторный
// confirm с тем же idempotency_key не создаёт второй лид, reference остаётся
// прежним, а payload сохраняется в файле.
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const STORE = join(process.cwd(), `tmp-leads-booking-${process.pid}.json`);
process.env.MONO_LEADS_STORE = STORE;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const {
  bookingPrefix,
  createBookingReference,
  isBookingReference,
  normalizeIdempotencyKey,
  referenceFromEntropy,
} = await import('../lib/widget-booking.ts');
const { findLeadByPayloadKey, saveLeadIdempotent } = await import('../lib/leads/server.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

// 1. Reference: префикс из названия, безопасный алфавит, формат.
check('prefix Dental House', bookingPrefix('Dental House') === 'DH');
check('prefix hotel', bookingPrefix('Vera Boutique Hotel') === 'VB');
check('prefix mono', bookingPrefix('mono.') === 'MO');
check('prefix single letter padded', bookingPrefix('D') === 'DK');
check('prefix empty fallback', bookingPrefix('') === 'BK');
const fixed = referenceFromEntropy('Dental House', Uint8Array.from([0, 1, 2, 3, 4]));
check('reference from entropy', fixed === 'DH-ABCDE', fixed);
check('reference format', isBookingReference(fixed));
check('reference no ambiguous characters', !/[IO01]/.test(fixed.split('-')[1] ?? ''), fixed);
check('random reference format', isBookingReference(createBookingReference('Dental House')));

// 2. Idempotency key: только безопасный алфавит и длина 8–64.
check('idempotency accepts uuid-like', normalizeIdempotencyKey('abc-123_XYZ') === 'abc-123_XYZ');
check('idempotency trims', normalizeIdempotencyKey('  abc-123_XYZ  ') === 'abc-123_XYZ');
check('idempotency rejects short', normalizeIdempotencyKey('short') === null);
check('idempotency rejects spaces', normalizeIdempotencyKey('has space in key') === null);
check('idempotency rejects non-string', normalizeIdempotencyKey(42) === null);

// 3. Файловый стор: первый save создаёт лид, второй с тем же ключом — нет.
const first = await saveLeadIdempotent(
  {
    name: 'Анна',
    phone: '+995 555 11 22 33',
    service: 'чистка',
    visitDate: '2026-11-05',
    source: 'widget',
    turnover: 'widget',
    payload: { reference: 'DH-ABCDE', surface: 'tool' },
  },
  'idem-key-12345678',
);

check('first lead saved', Boolean(first.id));
check('first lead marked created', first.created === true);
check('first reference kept', first.payload?.reference === 'DH-ABCDE', String(first.payload?.reference));
check('first idempotency kept', first.payload?.idempotency_key === 'idem-key-12345678');

const second = await saveLeadIdempotent(
  {
    name: 'Анна',
    phone: '+995 555 11 22 33',
    service: 'чистка',
    visitDate: '2026-11-05',
    source: 'widget',
    turnover: 'widget',
    payload: { reference: 'DH-ZZZZZ', surface: 'canvas' },
  },
  'idem-key-12345678',
);

check('second save returns the same lead', second.id === first.id, `${first.id} != ${second.id}`);
check('second save is not created', second.created === false);
check('second save keeps original reference', second.payload?.reference === 'DH-ABCDE', String(second.payload?.reference));
check('find by idempotency key', (await findLeadByPayloadKey('idempotency_key', 'idem-key-12345678'))?.id === first.id);
check('find by reference', (await findLeadByPayloadKey('reference', 'DH-ABCDE'))?.id === first.id);

const stored = JSON.parse(readFileSync(STORE, 'utf8')) as Array<{ id: string; name: string; payload?: Record<string, unknown> }>;
check('file store has one lead', stored.length === 1, String(stored.length));
check('file store keeps payload', stored[0]?.payload?.reference === 'DH-ABCDE');
check('file store keeps idempotency key', stored[0]?.payload?.idempotency_key === 'idem-key-12345678');

// 4. Миграция: unique-индексы действительно объявлены.
const migration = readFileSync(join(process.cwd(), 'supabase/migrations/023_widget_booking_reference.sql'), 'utf8');
check('migration has reference unique index', /landing_leads_reference_uidx/.test(migration));
check('migration has idempotency unique index', /landing_leads_idempotency_key_uidx/.test(migration));
check('migration has dialog index', /landing_leads_dialog_idx/.test(migration));
check('migration is a single transaction', /^begin;/m.test(migration) && /^commit;/m.test(migration));

rmSync(STORE, { force: true });

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
