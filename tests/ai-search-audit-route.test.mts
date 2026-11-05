// Контракт публичного /api/ai-search/audit без сети: валидация, флаг и лимит.
//
// Успешный путь проверяется отдельно на живом сайте (см. preflight), потому что
// он требует DNS и чужой сети. Здесь важно, чтобы анонимный роут не ходил в
// интернет на мусорный ввод и корректно отдавал 400/429/503.
process.env.AEO_AUDIT_ENABLED = 'true';

const { POST } = await import('../app/api/ai-search/audit/route.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function req(
  body: unknown,
  ip = '203.0.113.10',
  headers: Record<string, string> = {},
): Request {
  return new Request('http://localhost/api/ai-search/audit/', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

let response = await POST(req('not-json'));
let payload = await response.json();
check('broken JSON -> 400', response.status === 400, `status=${response.status}`);
check('400 has ok:false', payload.ok === false);

response = await POST(req({}));
payload = await response.json();
check('missing url -> 400', response.status === 400, `status=${response.status}`);

response = await POST(req({ url: '   ' }));
check('blank url -> 400', response.status === 400, `status=${response.status}`);

response = await POST(req({ url: 'ftp://example.com' }));
payload = await response.json();
check('non-http scheme -> 400', response.status === 400, `status=${response.status}`);
check('400 carries a human error', typeof payload.error === 'string' && payload.error.length > 0);

response = await POST(req({ url: 'https://metadata.google.internal/' }, '203.0.113.21'));
check('cloud metadata host -> 400', response.status === 400, `status=${response.status}`);

response = await POST(req({ url: 'https://10.0.0.1/' }, '203.0.113.22'));
check('private IP literal -> 400', response.status === 400, `status=${response.status}`);

// Лимит 5 / 10 минут: шестой вызов с того же IP должен получить 429.
for (let index = 0; index < 5; index += 1) {
  await POST(req('not-json', '203.0.113.12'));
}
response = await POST(req('not-json', '203.0.113.12'));
check('sixth call -> 429', response.status === 429, `status=${response.status}`);
check('429 has Retry-After', Boolean(response.headers.get('retry-after')));

// Внутренняя калибровка: токен снимает лимит, чтобы скрипт мог прогнать 10–20
// сайтов подряд. Без совпадающего токена заголовок ничего не открывает.
process.env.AEO_AUDIT_CALIBRATION_TOKEN = 'test-calibration';
const calibrationHeaders = { 'x-aeo-calibration': 'test-calibration' };
for (let index = 0; index < 6; index += 1) {
  await POST(req('not-json', '203.0.113.30', calibrationHeaders));
}
response = await POST(req('not-json', '203.0.113.30', calibrationHeaders));
check('calibration token bypasses the rate limit', response.status === 400, `status=${response.status}`);

process.env.AEO_AUDIT_ENABLED = 'false';
response = await POST(req({ url: 'ftp://example.com' }, '203.0.113.13'));
payload = await response.json();
check('disabled feature -> 503', response.status === 503, `status=${response.status}`);
check('503 has ok:false', payload.ok === false);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
