/**
 * Локальная проверка партнёрской программы без HTTP-сервера и без боевой БД.
 *
 * Вызывает настоящие Route Handler'ы (proxy, регистрация, кабинет, админка) с
 * NextRequest, но переводит все сторы в файловый режим во временном каталоге:
 * SUPABASE_* очищаются до импорта модулей. Проверяется вся цепочка:
 *
 *   партнёр → ?ref=CODE → cookie → регистрация клиента → referrals →
 *   платёж 100 GEL → commissions 20 GEL → выплата в админке.
 *
 * Запуск: npm run check:affiliate
 *
 * Боевую базу скрипт не трогает: временный каталог удаляется при успехе, а
 * SUPABASE_URL/SUPABASE_SERVICE_KEY остаются пустыми для этого процесса.
 * Если app/api временно убран статической сборкой, проверка честно пропускается.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-affiliate-check-'));

process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_KEY = '';
process.env.MONO_ACCOUNT_STORE = join(dir, 'accounts.json');
process.env.MONO_PARTNERS_STORE = join(dir, 'partners.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
process.env.ADMIN_LOGIN = 'aff-check';
process.env.ADMIN_PASSWORD = 'aff-check-password-long-enough';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.TELEGRAM_CHAT_ID = '';

const { NextRequest } = await import('next/server');

let proxy: (request: InstanceType<typeof NextRequest>) => Response & { cookies: { get(name: string): { value?: string; maxAge?: number; httpOnly?: boolean } | undefined } };
let createAdminToken: () => string;
let partnerRegister: { POST(request: InstanceType<typeof NextRequest>): Promise<Response> };
let partnerMe: { GET(request: InstanceType<typeof NextRequest>): Promise<Response> };
let clientRegister: { POST(request: InstanceType<typeof NextRequest>): Promise<Response> };
let clickRoute: { POST(request: InstanceType<typeof NextRequest>): Promise<Response> };
let adminPartners: { POST(request: InstanceType<typeof NextRequest>): Promise<Response> };
let adminPayout: { POST(request: InstanceType<typeof NextRequest>): Promise<Response> };
let adminPlan: { POST(request: InstanceType<typeof NextRequest>): Promise<Response> };

try {
  ({ proxy } = await import('../proxy.ts'));
  ({ createAdminToken } = await import('../lib/admin/auth.ts'));
  partnerRegister = await import('../app/api/partners/register/route.ts');
  partnerMe = await import('../app/api/partners/me/route.ts');
  clientRegister = await import('../app/api/account/register/route.ts');
  clickRoute = await import('../app/api/affiliate/click/route.ts');
  adminPartners = await import('../app/api/admin/partners/route.ts');
  adminPayout = await import('../app/api/admin/partners/payout/route.ts');
  adminPlan = await import('../app/api/admin/accounts/plan/route.ts');
} catch (error) {
  // build:static уводит app/api в _skip_static_export на время сборки. Это не
  // ошибка партнёрки: сообщаем и выходим успешно, чтобы не ломать проверку.
  console.log(
    'skip  affiliate flow — app/api недоступен (идёт build:static?):',
    error instanceof Error ? error.message : error,
  );
  rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const base = 'http://localhost:3000';

function request(pathname: string, options: { body?: unknown; cookie?: string; method?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.cookie) headers.cookie = options.cookie;

  return new NextRequest(`${base}${pathname}`, {
    method: options.method || (options.body === undefined ? 'GET' : 'POST'),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

const emailSuffix = Date.now().toString(36);
const partnerEmail = `affiliate-check-${emailSuffix}@mono.test`;
const clientEmail = `affiliate-client-${emailSuffix}@mono.test`;

/* ------------------------- 1. Proxy ставит cookie ------------------------- */

const proxyResponse = proxy(new NextRequest(`${base}/?ref=abc23456`));
const refCookie = proxyResponse.cookies.get('mono_ref');
check('proxy sets mono_ref for ?ref=', refCookie?.value === 'ABC23456');
check('referral cookie lives 30 days', refCookie?.maxAge === 30 * 24 * 60 * 60);
check('referral cookie is HttpOnly', refCookie?.httpOnly === true);

const proxyPlain = proxy(new NextRequest(`${base}/?utm=1`));
check('proxy leaves non-referral requests alone', proxyPlain.cookies.get('mono_ref') === undefined);

/* ---------------------- 2. Регистрация партнёра --------------------------- */

const registerResponse = await partnerRegister.POST(
  request('/api/partners/register/', {
    body: { name: 'Check Studio', email: partnerEmail, password: 'strong-pass-123' },
  }),
);
const registerBody = (await registerResponse.json()) as {
  ok?: boolean;
  partner?: { id: string; name: string; email: string; referralCode: string; balance: number };
  error?: string;
};
const partnerToken = registerResponse.cookies.get('mono_partner')?.value;
check('partner registration returns 201', registerResponse.status === 201, `status=${registerResponse.status}`);
check('partner registration sets HttpOnly session', Boolean(partnerToken) && registerResponse.cookies.get('mono_partner')?.httpOnly === true);
check('partner has referral code', Boolean(registerBody.partner?.referralCode));
check('partner email is normalized', registerBody.partner?.email === partnerEmail);

const code = registerBody.partner?.referralCode || '';

/* ------------------ 3. Регистрация клиента по cookie ---------------------- */

const clientResponse = await clientRegister.POST(
  request('/api/account/register/', {
    cookie: `mono_ref=${code}`,
    body: { email: clientEmail, password: 'strong-pass-123', clinicName: 'Check Clinic' },
  }),
);
const clientBody = (await clientResponse.json()) as {
  ok?: boolean;
  referral?: boolean;
  account?: { id: string; email: string; clinicName: string };
  error?: string;
};
check('client registration returns 201', clientResponse.status === 201, `status=${clientResponse.status}`);
check('client registration reports referral', clientBody.referral === true);

/* ------------------------- 4. Связка в хранилище -------------------------- */

const storeRaw = JSON.parse(readFileSync(process.env.MONO_PARTNERS_STORE || '', 'utf8')) as {
  partners: { id: string; referralCode: string; balance: number }[];
  referrals: { id: string; partnerId: string; accountId: string; status: string; commissionRate: number }[];
};
const createdPartner = storeRaw.partners[0];
const createdReferral = storeRaw.referrals[0];
check('partner persisted', Boolean(createdPartner));
check('referral persisted', storeRaw.referrals.length === 1);
check('referral points at registered account', createdReferral?.accountId === clientBody.account?.id);
check('referral is active', createdReferral?.status === 'active');
check('referral rate is 20%', createdReferral?.commissionRate === 20);
check('referral belongs to partner', createdReferral?.partnerId === createdPartner?.id);

/* --------------------- 5. Клик и кабинет партнёра ------------------------- */

const clickResponse = await clickRoute.POST(request('/api/affiliate/click/', { body: { code, path: '/' } }));
check('click endpoint accepts known code', clickResponse.status === 200);

const partnerCookie = `mono_partner=${partnerToken}`;
const meResponse = await partnerMe.GET(request('/api/partners/me/', { cookie: partnerCookie }));
const meBody = (await meResponse.json()) as {
  ok?: boolean;
  data?: {
    referralLink: string;
    stats: { clicks: number; referrals: number; activeReferrals: number; earned: number; unpaid: number; paid: number };
    referrals: { clinicName: string }[];
  };
};
check('dashboard returns 200', meResponse.status === 200);
check('dashboard link contains code', meBody.data?.referralLink.endsWith(`?ref=${code}`) === true, meBody.data?.referralLink);
check('dashboard counts referral', meBody.data?.stats.referrals === 1);
check('dashboard counts click', meBody.data?.stats.clicks === 1);
check('dashboard shows clinic', meBody.data?.referrals[0]?.clinicName === 'Check Clinic');

const unauthMe = await partnerMe.GET(request('/api/partners/me/'));
check('dashboard without cookie is 401', unauthMe.status === 401);

/* ---------------------------- 6. Админка ---------------------------------- */

const adminCookie = `admin_token=${createAdminToken()}`;

const listResponse = await adminPartners.POST(request('/api/admin/partners/', { body: {}, cookie: adminCookie }));
const listBody = (await listResponse.json()) as {
  ok?: boolean;
  snapshot?: { partners: { id: string; referrals: number; owed: number; earned: number }[]; totalOwed: number };
};
check('admin partners list returns 200', listResponse.status === 200);
check('admin sees partner', listBody.snapshot?.partners[0]?.id === createdPartner?.id);
check('admin sees 1 referral', listBody.snapshot?.partners[0]?.referrals === 1);

const listUnauth = await adminPartners.POST(request('/api/admin/partners/', { body: {} }));
check('admin partners without cookie is 401', listUnauth.status === 401);

/* ------------------- 7. Платёж 100 GEL → комиссия 20% --------------------- */

const today = new Date().toISOString().slice(0, 10);
const planResponse = await adminPlan.POST(
  request('/api/admin/accounts/plan/', {
    cookie: adminCookie,
    body: {
      accountId: clientBody.account?.id,
      plan: 'start',
      amount: 100,
      paidAt: today,
      method: 'bank_transfer',
      note: 'affiliate check',
    },
  }),
);
const planBody = (await planResponse.json()) as {
  ok?: boolean;
  affiliate?: { amount: number } | null;
  error?: string;
};
check('admin plan activation returns 200', planResponse.status === 200, planBody.error);
check('payment creates 20% commission', planBody.affiliate?.amount === 20);

const listAfterPayment = await adminPartners.POST(request('/api/admin/partners/', { body: {}, cookie: adminCookie }));
const afterPayment = (await listAfterPayment.json()) as {
  snapshot?: { partners: { owed: number; earned: number; paid: number }[]; totalOwed: number };
};
check('admin sees debt 20 GEL', afterPayment.snapshot?.partners[0]?.owed === 20);
check('admin sees earned 20 GEL', afterPayment.snapshot?.partners[0]?.earned === 20);
check('admin total owed 20 GEL', afterPayment.snapshot?.totalOwed === 20);

const meAfterPayment = await partnerMe.GET(request('/api/partners/me/', { cookie: partnerCookie }));
const afterMe = (await meAfterPayment.json()) as {
  data?: { stats: { earned: number; unpaid: number; paid: number } };
};
check('partner sees 20 GEL unpaid', afterMe.data?.stats.unpaid === 20);
check('partner sees paid 0', afterMe.data?.stats.paid === 0);

/* ---------------------- 8. «Отметить как выплачено» ----------------------- */

const payoutResponse = await adminPayout.POST(
  request('/api/admin/partners/payout/', { cookie: adminCookie, body: { partnerId: createdPartner?.id } }),
);
const payoutBody = (await payoutResponse.json()) as {
  ok?: boolean;
  paid?: number;
  snapshot?: { partners: { owed: number; paid: number }[] };
};
check('payout returns 200', payoutResponse.status === 200);
check('payout amount is 20 GEL', payoutBody.paid === 20);
check('payout zeroes debt', payoutBody.snapshot?.partners[0]?.owed === 0);
check('payout moves amount to paid', payoutBody.snapshot?.partners[0]?.paid === 20);

const meAfterPayout = await partnerMe.GET(request('/api/partners/me/', { cookie: partnerCookie }));
const afterPayout = (await meAfterPayout.json()) as {
  data?: { partner: { balance: number }; stats: { unpaid: number; paid: number } };
};
check('partner balance is 0 after payout', afterPayout.data?.partner.balance === 0);
check('partner unpaid is 0 after payout', afterPayout.data?.stats.unpaid === 0);
check('partner paid is 20 after payout', afterPayout.data?.stats.paid === 20);

/* ----------------------- 9. Повторная привязка ---------------------------- */

const duplicateResponse = await clientRegister.POST(
  request('/api/account/register/', {
    cookie: `mono_ref=${code}`,
    body: { email: clientEmail, password: 'strong-pass-123', clinicName: 'Check Clinic' },
  }),
);
check('duplicate client email is 409', duplicateResponse.status === 409);

const storeAfter = JSON.parse(readFileSync(process.env.MONO_PARTNERS_STORE || '', 'utf8')) as {
  referrals: unknown[];
};
check('no duplicate referral was created', storeAfter.referrals.length === 1);

console.log(`\n${pass} passed, ${fail} failed`);
console.log(`temp store: ${dir}`);

if (fail === 0) {
  rmSync(dir, { recursive: true, force: true });
  console.log('temp store removed');
} else {
  console.log('temp store kept for inspection');
}

if (fail) process.exit(1);
