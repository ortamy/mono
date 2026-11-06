// Контракт роутов AEO-Агента без сети и БД: auth, валидация, коды ошибок.
//
// Успешный путь здесь не проверяется — он требует Supabase и живых сайтов.
// Проверяем то, что ломается тихо: роут без админ-куки не должен доходить до
// хранилища, мусорный URL — до `after()`, а id отчёта — до запроса в БД.

process.env.ADMIN_LOGIN = 'admin';
process.env.ADMIN_PASSWORD = 'test-password-aeo';
// Хранилища в тесте нет: 503 должен быть детерминированным, а не зависеть от
// того, подгрузил ли раннер окружение.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { ADMIN_COOKIE_NAME, createAdminToken } = await import('../lib/admin/auth.ts');
const { resetRateLimit } = await import('../lib/rate-limit.ts');
const { NextRequest } = await import('next/server');
const { POST } = await import('../app/api/aeo-agent/run/route.ts');
const { GET } = await import('../app/api/aeo-agent/[id]/route.ts');
const { GET: LIST_GET } = await import('../app/api/aeo-agent/route.ts');
const { GET: HISTORY_GET } = await import('../app/api/aeo-agent/history/route.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const token = createAdminToken('admin');
const cookie = `${ADMIN_COOKIE_NAME}=${token}`;

function post(body: unknown, options: { authed?: boolean; raw?: boolean } = {}) {
  const { authed = true, raw = false } = options;
  return new NextRequest('http://localhost/api/aeo-agent/run', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authed ? { cookie } : {}),
    },
    body: raw ? String(body) : JSON.stringify(body),
  });
}

function get(id: string, options: { authed?: boolean } = {}) {
  const { authed = true } = options;
  return new NextRequest(`http://localhost/api/aeo-agent/${id}`, {
    method: 'GET',
    headers: authed ? { cookie } : {},
  });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

/* --- auth --- */

let response = await POST(post({ url: 'clinic.ge' }, { authed: false }));
let payload = await response.json();
check('POST без куки → 401', response.status === 401, `status=${response.status}`);
check('POST 401 отдаёт код', payload.code === 'UNAUTHORIZED');

response = await GET(get('b6ff4a51-6a0e-4d34-9f3a-3f0f6f0f0f0f', { authed: false }), params('b6ff4a51-6a0e-4d34-9f3a-3f0f6f0f0f0f'));
check('GET без куки → 401', response.status === 401, `status=${response.status}`);

/* --- валидация POST --- */

resetRateLimit('aeo:run:admin');

// 413 проверяем до всего остального: тело больше лимита режется до zod.
response = await POST(post({ url: 'clinic.ge', clientLabel: 'x'.repeat(5000) }));
payload = await response.json();
check('слишком большое тело → 413', response.status === 413, `status=${response.status}`);

response = await POST(post('{', { raw: true }));
check('битый JSON → 400', response.status === 400, `status=${response.status}`);

response = await POST(post({}));
payload = await response.json();
check('пустое тело → 400', response.status === 400, `status=${response.status}`);
check('пустое тело отдаёт BAD_REQUEST', payload.code === 'BAD_REQUEST');

response = await POST(post({ url: '   ' }));
check('пробельный url → 400', response.status === 400, `status=${response.status}`);

response = await POST(post({ url: 'https://пример сайт' }));
check('невалидный url → 400', response.status === 400, `status=${response.status}`);

response = await POST(post({ url: 'clinic.ge', competitors: 'not-an-array' }));
check('competitors не массив → 400', response.status === 400, `status=${response.status}`);

// Лимит — 6 запусков в минуту: сбрасываем счётчик, чтобы проверять zod, а не 429.
resetRateLimit('aeo:run:admin');
response = await POST(post({ url: 'clinic.ge', competitors: ['a.ge', 'b.ge', 'c.ge', 'd.ge'] }));
payload = await response.json();
check('четыре конкурента → 400', response.status === 400, `status=${response.status}`);
check('лимит конкурентов назван в ошибке', /3/.test(String(payload.error)));

/* --- валидация GET --- */

response = await GET(get('not-a-uuid'), params('not-a-uuid'));
payload = await response.json();
check('GET с мусорным id → 400', response.status === 400, `status=${response.status}`);
check('GET 400 отдаёт BAD_ID', payload.code === 'BAD_ID');

// Валидный id без Supabase: до БД дошли, но хранилища нет — честный 503,
// а не 500 и не пустой отчёт.
response = await GET(
  get('b6ff4a51-6a0e-4d34-9f3a-3f0f6f0f0f0f'),
  params('b6ff4a51-6a0e-4d34-9f3a-3f0f6f0f0f0f'),
);
payload = await response.json();
check('GET без хранилища → 503', response.status === 503, `status=${response.status}`);
check('503 называет причину', payload.code === 'SUPABASE_NOT_CONFIGURED', String(payload.code));

/* --- список прогонов (для карточки) --- */

response = await LIST_GET(new NextRequest('http://localhost/api/aeo-agent'));
check('список без куки → 401', response.status === 401, `status=${response.status}`);

response = await LIST_GET(
  new NextRequest('http://localhost/api/aeo-agent', { headers: { cookie } }),
);
payload = await response.json();
check('список без хранилища → 503', response.status === 503, `status=${response.status}`);
check('список 503 называет причину', payload.code === 'SUPABASE_NOT_CONFIGURED');

/* --- история (тренд) --- */

response = await HISTORY_GET(new NextRequest('http://localhost/api/aeo-agent/history?origin=clinic.ge'));
check('история без куки → 401', response.status === 401, `status=${response.status}`);

response = await HISTORY_GET(
  new NextRequest('http://localhost/api/aeo-agent/history', { headers: { cookie } }),
);
payload = await response.json();
check('история без origin → 400', response.status === 400, `status=${response.status}`);
check('история 400 отдаёт BAD_ORIGIN', payload.code === 'BAD_ORIGIN');

response = await HISTORY_GET(
  new NextRequest('http://localhost/api/aeo-agent/history?origin=clinic.ge', {
    headers: { cookie },
  }),
);
payload = await response.json();
check('история без хранилища → 503', response.status === 503, `status=${response.status}`);
check('история 503 называет причину', payload.code === 'SUPABASE_NOT_CONFIGURED');

/* --- лимит запусков --- */

resetRateLimit('aeo:run:admin');
let lastStatus = 0;
for (let index = 0; index < 7; index += 1) {
  // Тело заведомо невалидное: лимит считается до валидации, поэтому запросы
  // дешёвые и не ходят в сеть, но слот занимают.
  const limited = await POST(post({ url: '   ' }));
  lastStatus = limited.status;
}
check('седьмой запуск в минуту → 429', lastStatus === 429, `status=${lastStatus}`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
