// Партнёрская программа: контракт чистых функций и наличие ключевых файлов.
// Тест не ходит в БД: проверяет то, что можно проверить без сервера.
import { readFileSync } from 'node:fs';

import {
  COMMISSION_RATE,
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_CODE_LENGTH,
  REFERRAL_PARAM,
  commissionAmount,
  commissionRateLabel,
  generateReferralCode,
  isReferralCode,
  normalizeReferralCode,
  normalizeReferralCodeOrNull,
  referralLink,
} from '../lib/affiliate.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/**
 * Чтение серверного роута, который `scripts/build-static.mjs` временно уводит в
 * `app/api/_skip_static_export` на время статической сборки. Если файла нет
 * (сборка идёт прямо сейчас), возвращаем пустую строку — проверка ниже будет
 * пропущена с явным сообщением, а не упадёт.
 */
const readApiRoute = (rel: string) => {
  try {
    return read(rel);
  } catch {
    return '';
  }
};

/* ------------------------------- константы -------------------------------- */

check('referral query param is ref', REFERRAL_PARAM === 'ref');
check('referral cookie is mono_ref', REFERRAL_COOKIE === 'mono_ref');
check('referral cookie lives 30 days', REFERRAL_COOKIE_MAX_AGE === 30 * 24 * 60 * 60);
check('default commission is 20%', COMMISSION_RATE === 20);
check('code length is 8', REFERRAL_CODE_LENGTH === 8);

/* ----------------------------- нормализация ------------------------------- */

check('normalize lowercases', normalizeReferralCode('ab12cd34') === 'AB12CD34');
check('normalize trims spaces', normalizeReferralCode('  ab12cd34  ') === 'AB12CD34');
check('normalize strips separators', normalizeReferralCode('AB-12 CD34') === 'AB12CD34');
check('normalize caps length at 16', normalizeReferralCode('A'.repeat(40)).length === 16);
check('normalize empty input', normalizeReferralCode(null) === '' && normalizeReferralCode('') === '');

check('valid 8-char code accepted', isReferralCode('AB12CD34'));
check('short code rejected', !isReferralCode('AB12C'));
check('symbols rejected', !isReferralCode('AB-12CD34'));
check('normalizeOrNull returns code', normalizeReferralCodeOrNull('ab12cd34') === 'AB12CD34');
check('normalizeOrNull drops garbage', normalizeReferralCodeOrNull('!!!') === null);

/* ------------------------------ генерация --------------------------------- */

const codes = new Set<string>();
let alphabetOk = true;
for (let index = 0; index < 400; index += 1) {
  const code = generateReferralCode();
  codes.add(code);
  if (code.length !== REFERRAL_CODE_LENGTH) alphabetOk = false;
  if (!/^[A-HJKMNP-Z2-9]+$/.test(code)) alphabetOk = false;
}
check('generated codes match alphabet and length', alphabetOk);
check('generated codes are unique enough', codes.size >= 399, `unique=${codes.size}`);

/* -------------------------------- ссылка ---------------------------------- */

check(
  'referral link uses root and ref param',
  referralLink('ab12cd34', 'https://mono-79im.onrender.com') ===
    'https://mono-79im.onrender.com/?ref=AB12CD34',
);
check(
  'referral link strips trailing slash from base',
  referralLink('AB12CD34', 'https://mono-79im.onrender.com/') ===
    'https://mono-79im.onrender.com/?ref=AB12CD34',
);

/* ------------------------------- комиссия --------------------------------- */

check('20% of 100 = 20', commissionAmount(100) === 20);
check('20% of 200 = 40', commissionAmount(200) === 40);
check('20% of 33.33 rounds to 6.67', commissionAmount(33.33) === 6.67);
check('custom rate 15% of 200 = 30', commissionAmount(200, 15) === 30);
check('zero/negative payment gives 0', commissionAmount(0) === 0 && commissionAmount(-100) === 0);
check('NaN payment gives 0', commissionAmount(Number.NaN) === 0);
check('rate label is 20%', commissionRateLabel() === '20%');
check('fractional rate label', commissionRateLabel(12.5) === '12.50%');

/* ------------------------- контракт файлов и схемы ------------------------ */

const migration = read('../supabase/migrations/006_affiliate.sql');
check('migration creates partners', /create table if not exists public\.partners/.test(migration));
check('migration creates referrals', /create table if not exists public\.referrals/.test(migration));
check('migration creates commissions', /create table if not exists public\.commissions/.test(migration));
check('migration has password_hash', migration.includes('password_hash'));
check('one account can have only one partner', /unique \(account_id\)/.test(migration));
check('all affiliate tables enable RLS', (migration.match(/enable row level security/g) || []).length >= 5);

const proxySrc = read('../proxy.ts');
check('proxy sets referral cookie', proxySrc.includes('REFERRAL_COOKIE') && proxySrc.includes('applyReferralCookie'));

const registerSrc = readApiRoute('../app/api/account/register/route.ts');
if (registerSrc) {
  check('client registration reads referral cookie', registerSrc.includes('REFERRAL_COOKIE'));
  check('client registration creates referral', registerSrc.includes('createReferralForAccount'));
} else {
  console.log('skip  client registration checks — app/api временно убран сборкой build:static');
}

const planSrc = readApiRoute('../app/api/admin/accounts/plan/route.ts');
if (planSrc) {
  check(
    'admin activation grants access through the marketplace (commission moves with the order)',
    planSrc.includes('grantMarketplaceOrder') && planSrc.includes('createMarketplaceOrder'),
  );
} else {
  console.log('skip  payment commission check — app/api временно убран сборкой build:static');
}

const adminSrc = read('../components/admin/admin-dashboard.tsx');
check('admin has partners tab', adminSrc.includes("id: 'partners'") && adminSrc.includes('PartnersPanel'));

const footerSrc = read('../components/shop/shop-footer.tsx') + read('../components/site-footer.tsx');
// Ссылки подвала вынесены в массив COLUMNS, поэтому проверяем и JSX-форму
// href="/partners", и объектную href: '/partners'.
check('site footer links to /partners', /href\s*[:=]\s*['"]\/partners['"]/.test(footerSrc));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
