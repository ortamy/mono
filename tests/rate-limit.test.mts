// M-5: без Supabase лимитер обязан падать в память процесса и всё равно
// ограничивать запросы. Общий путь проверяется на проде после миграции 005.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { checkRateLimit, resetRateLimit } = await import('../lib/rate-limit.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const options = { windowMs: 60_000, max: 2 };

resetRateLimit('memory-test');
const first = await checkRateLimit('memory-test', options);
const second = await checkRateLimit('memory-test', options);
const third = await checkRateLimit('memory-test', options);

check('first request allowed', !first.limited);
check('second request allowed', !second.limited);
check('third request limited', third.limited);
check('remaining is zero on limit', third.remaining === 0);
check('retryAfter is positive', third.retryAfter >= 1, String(third.retryAfter));

const other = await checkRateLimit('memory-test-other', options);
check('different key has its own window', !other.limited);

resetRateLimit('memory-test');
const afterReset = await checkRateLimit('memory-test', options);
check('reset clears the window', !afterReset.limited);

resetRateLimit();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
