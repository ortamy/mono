// Контракт публичного /api/ai-search/audit без сети: валидация, флаг и лимит.
//
// Успешный путь проверяется отдельно на живом сайте (см. preflight), потому что
// он требует DNS и чужой сети. Здесь важно, чтобы анонимный роут не ходил в
// интернет на мусорный ввод и корректно отдавал 400/429/503, а администратор
// (сессия /admin или accounts.role = 'admin') не упирался в лимит 5/10 минут.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.AEO_AUDIT_ENABLED = 'true';
process.env.ADMIN_LOGIN = 'audit-admin';
process.env.ADMIN_PASSWORD = 'audit-password';
// Хранилища Supabase в тесте нет: аккаунты читаются из файлового стора, а
// лимитер — из памяти процесса, поэтому ответы детерминированы.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-audit-accounts-'));
const STORE_PATH = join(STORE_DIR, 'accounts.json');

const ACCOUNT_BASE = {
  clinicName: 'Dental House',
  domain: '',
  apiKey: 'sk_live_test',
  knowledge: '',
  plan: 'free',
  createdAt: '2026-10-30T00:00:00.000Z',
  onboarding: { clinicName: true, knowledge: false, snippet: false },
  widgetEnabled: true,
  widget: {},
  webhookUrl: '',
  icsUrl: '',
  intelligenceExpiresAt: null,
  intelligenceLevelPurchased: null,
  passwordHash: 'test-hash',
  passwordSalt: 'test-salt',
};

const now = new Date().toISOString();
writeFileSync(
  STORE_PATH,
  JSON.stringify({
    accounts: [
      { ...ACCOUNT_BASE, id: 'acc-admin', email: 'founder@mono.site', role: 'admin' },
      { ...ACCOUNT_BASE, id: 'acc-client', email: 'client@clinic.ge', role: 'user' },
    ],
    sessions: {
      'admin-session-token': { accountId: 'acc-admin', createdAt: now },
      'client-session-token': { accountId: 'acc-client', createdAt: now },
    },
    chatLogs: [],
  }),
);
process.env.MONO_ACCOUNT_STORE = STORE_PATH;

const { NextRequest } = await import('next/server');
const { ADMIN_COOKIE_NAME, createAdminToken } = await import('../lib/admin/auth.ts');
const { POST } = await import('../app/api/ai-search/audit/route.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const ADMIN_COOKIE = `${ADMIN_COOKIE_NAME}=${createAdminToken()}`;
const ADMIN_ACCOUNT_COOKIE = 'mono_account=admin-session-token';
const CLIENT_ACCOUNT_COOKIE = 'mono_account=client-session-token';

function req(
  body: unknown,
  ip = '203.0.113.10',
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest('http://localhost/api/ai-search/audit/', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** Шесть запросов подряд: шесть попыток до лимита и седьмая, уже сверх него. */
async function burst(ip: string, headers: Record<string, string> = {}) {
  for (let index = 0; index < 5; index += 1) {
    await POST(req('not-json', ip, headers));
  }
  return POST(req('not-json', ip, headers));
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

/* ------------------------- лимит 5 / 10 минут --------------------------- */

// Шестой вызов с того же IP и без админских признаков получает 429.
response = await burst('203.0.113.12');
check('sixth anonymous call -> 429', response.status === 429, `status=${response.status}`);
check('429 has Retry-After', Boolean(response.headers.get('retry-after')));

// Подделанная/протухшая админская кука ничего не открывает.
response = await burst('203.0.113.13', { cookie: `${ADMIN_COOKIE_NAME}=forged.token` });
check('forged admin cookie keeps the limit', response.status === 429, `status=${response.status}`);

/* ------------------------ безлимит для администратора -------------------- */

// Сессия /admin: основатель заходит в панель и проверяет сайты лидов пачками.
response = await burst('203.0.113.30', { cookie: ADMIN_COOKIE });
check('admin session bypasses the rate limit', response.status === 400, `status=${response.status}`);

// Клиентский аккаунт с accounts.role = 'admin': тот же признак, что и корона
// в шапке (миграция 022), — отдельной таблицы ролей для сканера нет.
response = await burst('203.0.113.31', { cookie: ADMIN_ACCOUNT_COOKIE });
check('account role=admin bypasses the rate limit', response.status === 400, `status=${response.status}`);

// Скрипты без браузера присылают Bearer вместо куки — сессия та же.
response = await burst('203.0.113.32', { authorization: 'Bearer admin-session-token' });
check('admin Bearer token bypasses the rate limit', response.status === 400, `status=${response.status}`);

// Обычный клиент остаётся в лимите: роль не «админ по умолчанию».
response = await burst('203.0.113.33', { cookie: CLIENT_ACCOUNT_COOKIE });
check('regular account keeps the rate limit', response.status === 429, `status=${response.status}`);

/* ------------------------------ калибровка ------------------------------- */

// Внутренняя калибровка: токен снимает лимит, чтобы скрипт мог прогнать 10–20
// сайтов подряд. Без совпадающего токена заголовок ничего не открывает.
process.env.AEO_AUDIT_CALIBRATION_TOKEN = 'test-calibration';
const calibrationHeaders = { 'x-aeo-calibration': 'test-calibration' };
for (let index = 0; index < 6; index += 1) {
  await POST(req('not-json', '203.0.113.40', calibrationHeaders));
}
response = await POST(req('not-json', '203.0.113.40', calibrationHeaders));
check('calibration token bypasses the rate limit', response.status === 400, `status=${response.status}`);

/* -------------------------------- флаг ---------------------------------- */

process.env.AEO_AUDIT_ENABLED = 'false';
response = await POST(req({ url: 'ftp://example.com' }, '203.0.113.13'));
payload = await response.json();
check('disabled feature -> 503', response.status === 503, `status=${response.status}`);
check('503 has ok:false', payload.ok === false);

/* ------------------------------- пейволл --------------------------------- */
// Обрезка чек-листа проверяется по исходнику роута: успешный скан требует
// живой сети, а контракт самих функций — tests/aeo-paywall.test.mts.
// Инвариант: ответ обрезается ДО кэша, иначе админский payload утечёт гостю.
const routeSource = readFileSync(
  new URL('../app/api/ai-search/audit/route.ts', import.meta.url),
  'utf8',
);
check(
  'paywall: the route redacts checks and keys the cache by tier',
  routeSource.includes('const tier = auditAccessOf(unlimited)') &&
    routeSource.includes('auditCacheKey(new URL(normalized).origin, tier, profile.id)') &&
    routeSource.includes('withAuditAccess(payload, tier)') &&
    routeSource.indexOf('withAuditAccess(payload, tier)') <
      routeSource.indexOf('cacheSet(cacheKey, shaped)'),
);
check(
  'profile: the route accepts the profile and reranks topIssues before redaction',
  routeSource.includes("profile: z.enum(['aeo', 'web3-trust', 'b2a-readiness']).optional()") &&
    routeSource.includes('if (profile.rerank)') &&
    routeSource.includes('topIssuesForProfile(payload.checks, profile)') &&
    routeSource.indexOf('topIssuesForProfile(payload.checks, profile)') <
      routeSource.indexOf('withAuditAccess(payload, tier)'),
);
check(
  'B2A overlay runs only for the B2A profile',
  routeSource.includes('runAeoScan(normalized, {') &&
    routeSource.includes("b2a: profile.id === 'b2a-readiness'"),
);
const typesSource = readFileSync(
  new URL('../lib/aeo-audit/types.ts', import.meta.url),
  'utf8',
);
check(
  'paywall: the response contract exposes the access tier',
  typesSource.includes("export type AuditAccess = 'admin' | 'guest'") &&
    typesSource.includes('access?: AuditAccess'),
);

rmSync(STORE_DIR, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
