// Срок подписки (миграция 018): правила продления и фаз. Чистые функции, без
// сети и fs — поэтому проверяем границы, а не сценарии.
import {
  EXPIRING_SOON_DAYS,
  PLAN_PERIOD_DAYS,
  billingPlanOf,
  daysUntilExpiry,
  deriveExpiryFromPayments,
  isPlanExpired,
  nextPlanExpiry,
  planPhaseOf,
} from '../lib/accounts/lifecycle.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-10-29T12:00:00.000Z');
const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString();

// ── Фазы ────────────────────────────────────────────────────────────────────
check('free — всегда free, даже со сроком в прошлом', planPhaseOf({ plan: 'free', expiresAt: iso(-40) }, now) === 'free');
check('платный без срока — open, а не expired', planPhaseOf({ plan: 'start', expiresAt: null }, now) === 'open');
check('битая дата — open (опечатка не гасит оплаченный виджет)', planPhaseOf({ plan: 'start', expiresAt: 'не дата' }, now) === 'open');
check('срок в прошлом — expired', planPhaseOf({ plan: 'start', expiresAt: iso(-1) }, now) === 'expired');
check('срок ровно сейчас — expired', planPhaseOf({ plan: 'start', expiresAt: new Date(now).toISOString() }, now) === 'expired');
check('срок далеко — active', planPhaseOf({ plan: 'growth', expiresAt: iso(20) }, now) === 'active');
check(
  `срок через ${EXPIRING_SOON_DAYS} дней — expiring`,
  planPhaseOf({ plan: 'growth', expiresAt: iso(EXPIRING_SOON_DAYS) }, now) === 'expiring',
);

// ── Действующий тариф (P0-05): просроченный платный = бесплатный ────────────
check('просроченный start даёт free-лимит', billingPlanOf('start', iso(-1), now) === 'free');
check('просроченный growth даёт free-лимит', billingPlanOf('growth', iso(-40), now) === 'free');
check('активный start остаётся start', billingPlanOf('start', iso(5), now) === 'start');
check('платный без срока — бессрочно (legacy)', billingPlanOf('start', null, now) === 'start');
check('free всегда free', billingPlanOf('free', iso(-40), now) === 'free');

// ── Продление ───────────────────────────────────────────────────────────────
const first = nextPlanExpiry(null, '2026-10-29');
check(
  'первый платёж: срок = дата оплаты + период',
  first === new Date(Date.parse('2026-10-29') + PLAN_PERIOD_DAYS * DAY).toISOString(),
  String(first),
);

// Оплата заранее: остаток не сгорает.
const early = nextPlanExpiry(iso(10), iso(0));
check(
  'оплата заранее продлевает от текущего срока',
  early === iso(10 + PLAN_PERIOD_DAYS),
  String(early),
);

// Оплата с опозданием: просроченные дни не дарятся.
const late = nextPlanExpiry(iso(-20), iso(0));
check('оплата с опозданием считается от даты оплаты', late === iso(PLAN_PERIOD_DAYS), String(late));

check(
  'три периода = три срока',
  nextPlanExpiry(null, '2026-10-29', 3) === new Date(Date.parse('2026-10-29') + 3 * PLAN_PERIOD_DAYS * DAY).toISOString(),
);
check('periods=0 трактуется как один', nextPlanExpiry(null, '2026-10-29', 0) === nextPlanExpiry(null, '2026-10-29', 1));
check('неразбираемая дата оплаты — null, а не «сегодня»', nextPlanExpiry(null, 'мусор') === null);

// ── Вывод срока из книги платежей ───────────────────────────────────────────
const derived = deriveExpiryFromPayments(['2026-08-01', '2026-09-15', '2026-09-01']);
check(
  'выводится от самого позднего платежа',
  derived === new Date(Date.parse('2026-09-15') + PLAN_PERIOD_DAYS * DAY).toISOString(),
  String(derived),
);
check('пустая книга — null', deriveExpiryFromPayments([]) === null);
check('книга из мусора — null', deriveExpiryFromPayments(['x', 'y']) === null);

// ── Остаток и признак просрочки ─────────────────────────────────────────────
check('daysUntilExpiry: 5 дней вперёд', daysUntilExpiry(iso(5), now) === 5);
check('daysUntilExpiry: просрочка отрицательна', (daysUntilExpiry(iso(-5), now) ?? 0) < 0);
check('daysUntilExpiry: нет срока — null', daysUntilExpiry(null, now) === null);
check('isPlanExpired: прошлое', isPlanExpired(iso(-1), now) === true);
check('isPlanExpired: будущее', isPlanExpired(iso(1), now) === false);
check('isPlanExpired: нет срока — не просрочен', isPlanExpired(null, now) === false);

// ── Границы периода ─────────────────────────────────────────────────────────
check('период ровно 30 дней', PLAN_PERIOD_DAYS === 30);
check('«скоро кончится» — 7 дней', EXPIRING_SOON_DAYS === 7);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
