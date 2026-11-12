// Шапка: состояние авторизации из серверной сессии, профиль/аватар, меню
// пользователя, админ-ссылка и мобильный блок аккаунта.
//
// Эти проверки — стражи контракта, который легко потерять при следующей правке:
//  - шапка получает пользователя с сервера (кука + accountByToken), а не
//    дорисовывает его после гидратации — иначе «мигание» кнопок входа вернётся;
//  - кука HttpOnly/SameSite=Lax и ставится только сервером на вход/регистрацию;
//  - выход чистит и сессию, и куку;
//  - админ-роль видит «Админ-панель» первой строкой меню, клиент — нет;
//  - живая админская сессия (admin_token) тоже делает шапку админской: корона,
//    «Админ-панель» и профиль вместо «Войти», причём без похода в БД и главнее
//    клиентской куки;
//  - выход из меню шапки стирает обе куки: mono_account и admin_token;
//  - в бургер-меню авторизованного есть имя/почта, настройки и «Выйти»;
//  - клиентская шапка осталась только у публичной документации /docs
//    (статический шелл, где cookies() недоступны).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { adminHeaderUser, displayNameOf, headerUserOf, initialsOf } from '../lib/accounts/header-user.ts';
import { headerCopy } from '../lib/header-nav.ts';
import type { Account } from '../lib/accounts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

/* -------------------------------- модель -------------------------------- */

const account = (patch: Partial<Account> = {}): Account =>
  ({
    id: 'acc-1',
    email: 'owner@dental.ge',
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
    ...patch,
  }) as unknown as Account;

const dental = account();
const user = headerUserOf(dental);
check('profile name comes from the company', user.name === 'Dental House');
check('profile email is the account email', user.email === 'owner@dental.ge');
check('initials are two letters', user.initials === 'DH', user.initials);
check('regular client is not admin', user.role === 'user' && user.isAdmin === false);

// Админ видит в шапке себя, а не тестовый кабинет: название компании у него
// остаётся в аккаунте, но подписью служит почта. Иначе тестовый «Dental House»
// выглядел бы как чужой вход.
const adminHeaded = headerUserOf(
  account({ role: 'admin', email: 'founder@mono.site', clinicName: 'Dental House' }),
);
check('admin name is the person, not the test company', adminHeaded.name === 'founder', adminHeaded.name);
check('admin header still carries the full email', adminHeaded.email === 'founder@mono.site');
check('admin initials come from the person', adminHeaded.initials === 'FO', adminHeaded.initials);
check('admin header is still marked as admin', adminHeaded.isAdmin === true && adminHeaded.role === 'admin');

check('name falls back to the email local part', displayNameOf(account({ clinicName: '', email: 'nina@shop.ge' })) === 'nina');
check('empty clinic and email fall back to brand', displayNameOf(account({ clinicName: '', email: '' })) === 'mono.');
check('name strips control characters', displayNameOf(account({ clinicName: '  Evil\n\tName  ' })) === 'Evil Name');
check('long name is clamped', displayNameOf(account({ clinicName: 'A'.repeat(120) })).length === 48);
check('single-word initials take two letters', initialsOf('owner') === 'OW', initialsOf('owner'));
check('cjk initials stay intact', initialsOf('Моно Студия') === 'МС');

// Роль аккаунта — accounts.role (миграция 022). headerUserOf про админскую куку
// не знает: живую сессию /admin собирает отдельный adminHeaderUser, поэтому
// клиент с тем же названием компании не превращается в админа.
const dbAdmin = headerUserOf(account({ role: 'admin' }));
check('role=admin makes the user admin', dbAdmin.isAdmin === true && dbAdmin.role === 'admin');
check('account profile stays a client without the role', user.isAdmin === false && user.role === 'user');
check('admin role is serializable data only', !JSON.stringify(dbAdmin).includes('admin_token'));

// Живая сессия /admin: профиль из staff-логина, без БД и без почты.
const adminSessionUser = adminHeaderUser('7zGnfK9PJHvZxL');
check('admin session name is the staff login', adminSessionUser.name === '7zGnfK9PJHvZxL', adminSessionUser.name);
check('admin session initials come from the login', adminSessionUser.initials === '7Z', adminSessionUser.initials);
check('admin session is always admin', adminSessionUser.role === 'admin' && adminSessionUser.isAdmin === true);
check('admin session has no email line', adminSessionUser.email === '');
check('admin session never carries the token', !JSON.stringify(adminSessionUser).includes('admin_token'));

/* --------------------------- кука и SSR-сессия --------------------------- */

const cookieSrc = read('lib/accounts/session-cookie.ts');
check('session cookie is named mono_account', cookieSrc.includes("ACCOUNT_COOKIE_NAME = 'mono_account'"));
check('session cookie is HttpOnly and Lax', cookieSrc.includes('httpOnly: true') && cookieSrc.includes("sameSite: 'lax'"));
check('session cookie lives as long as the DB session', cookieSrc.includes('ACCOUNT_COOKIE_MAX_AGE = 30 * 24 * 60 * 60'));
check('session cookie is Secure in production', cookieSrc.includes("secure: process.env.NODE_ENV === 'production'"));
check('login sets the session cookie', read('app/api/account/login/route.ts').includes('setAccountSessionCookie'));
check('register sets the session cookie', read('app/api/account/register/route.ts').includes('setAccountSessionCookie'));
check(
  'logout clears the session cookie and the server session',
  read('app/api/account/logout/route.ts').includes('clearAccountSessionCookie') &&
    read('app/api/account/logout/route.ts').includes('logoutAccount'),
);
check(
  'logout clears the admin session cookie too',
  read('app/api/account/logout/route.ts').includes('ADMIN_COOKIE_NAME') &&
    read('app/api/account/logout/route.ts').includes('maxAge: 0'),
);
check(
  'me accepts Bearer and cookie, and backfills the cookie',
  read('app/api/account/me/route.ts').includes('accountTokenFromRequest') &&
    read('app/api/account/me/route.ts').includes('setAccountSessionCookie'),
);
check(
  'me response is not cacheable',
  read('app/api/account/me/route.ts').includes("'cache-control', 'no-store'"),
);

const sessionSrc = read('lib/accounts/header-session.ts');
check('header session validates the server session', sessionSrc.includes('accountByToken'));
check('header session reads HttpOnly cookies', sessionSrc.includes('await cookies()'));
check(
  'header session reads the admin session cookie',
  sessionSrc.includes('ADMIN_COOKIE_NAME') &&
    sessionSrc.includes('readAdminToken') &&
    sessionSrc.includes('adminHeaderUser'),
);
check(
  'the admin session is resolved before the client cookie',
  sessionSrc.indexOf('readAdminToken(') !== -1 &&
    sessionSrc.indexOf('readAdminToken(') <
      sessionSrc.indexOf('const token = jar.get(ACCOUNT_COOKIE_NAME)'),
);
check(
  'the admin session is not cached, so sign out is immediate',
  sessionSrc.indexOf('return adminHeaderUser(') !== -1 &&
    sessionSrc.indexOf('return adminHeaderUser(') < sessionSrc.indexOf('cache.get('),
);
check('header session is skipped in static export', sessionSrc.includes("process.env.STATIC_EXPORT !== 'true'"));
check('header session degrades instead of throwing', sessionSrc.includes('catch (error)'));

const headerUserSrc = read('lib/accounts/header-user.ts');
check(
  'header has separate account and admin-session builders',
  headerUserSrc.includes('export function headerUserOf(') &&
    headerUserSrc.includes('export function adminHeaderUser(') &&
    headerUserSrc.includes("account.role === 'admin'"),
);

check('server header wrapper exists', exists('components/site-header-server.tsx'));
const serverHeaderSrc = read('components/site-header-server.tsx');
check(
  'server header passes the session user into the client header',
  serverHeaderSrc.includes('headerUserFromCookies') && serverHeaderSrc.includes('<SiteHeader user={user} />'),
);

/* ----------------------------- клиентская шапка --------------------------- */

const headerSrc = read('components/site-header.tsx');
check(
  'header exposes a stable SSR auth anchor',
  headerSrc.includes('data-header-auth') && headerSrc.includes("user.isAdmin ? 'admin' : 'user'"),
);
check(
  'header renders the profile instead of the CTA for signed-in users',
  headerSrc.includes('<HeaderUserMenu') && headerSrc.includes('{user ? (') && headerSrc.includes('<CtaLabel cta={cta} />'),
);
check(
  'header can upgrade legacy localStorage sessions',
  headerSrc.includes('currentSnapshot') && headerSrc.includes('sessionToken'),
);
check('header signs out and refreshes the server render', headerSrc.includes('router.refresh') && headerSrc.includes('signOut()'));
check(
  'guest header offers a login entry',
  headerSrc.includes('href="/login"') && headerSrc.includes('{copy.login}') && headerSrc.includes('onAuthPage'),
);
check(
  'login entry is hidden on the auth screens',
  headerSrc.includes("path === '/login'") && headerSrc.includes("path === '/register'"),
);

const menuSrc = read('components/header-user-menu.tsx');
check('profile menu links the dashboard', menuSrc.includes('href="/dashboard"'));
check('profile menu links settings', menuSrc.includes('href="/dashboard/settings"'));
check('profile menu links the admin panel for admins', menuSrc.includes('href="/admin"') && menuSrc.includes('user.isAdmin'));
check('profile menu renders the sign out action', menuSrc.includes('copy.signOut') && menuSrc.includes('onSignOut'));
check('profile menu closes on Escape and outside click', menuSrc.includes("event.key !== 'Escape'") && menuSrc.includes("'pointerdown'"));
check('admin avatar is visually marked', menuSrc.includes('Crown') && menuSrc.includes('--hdr-admin'));
check('admin profile menu hides the empty email line', menuSrc.includes('user.email ?'));

/* ------------------------------ бургер-меню ------------------------------ */

const siteMenuSrc = read('components/site-menu.tsx');
check('burger menu receives the session user', siteMenuSrc.includes('user: HeaderUser | null'));
check(
  'burger menu shows the name and, when present, the email',
  siteMenuSrc.includes('{user.name}') && siteMenuSrc.includes('{user.email ?'),
);
check('burger menu has the admin link', siteMenuSrc.includes('href="/admin"') && siteMenuSrc.includes('copy.adminPanel'));
check('burger menu has settings and sign out', siteMenuSrc.includes('href="/dashboard/settings"') && siteMenuSrc.includes('copy.signOut'));
check(
  'burger menu offers the login entry to guests',
  siteMenuSrc.includes('{!user && (') && siteMenuSrc.includes('copy.login') && siteMenuSrc.includes('href="/login"'),
);

/* -------------------------- перекрёстные ссылки -------------------------- */

// Две формы входа остаются разными (клиент — email/пароль, сотрудник — staff-
// логин), но больше не «невидимы» друг для друга: с клиентского входа есть
// ссылка в админку и наоборот.
const authFormSrc = read('components/auth/auth-form.tsx');
check(
  'client login links staff to the admin login',
  authFormSrc.includes('href="/admin/login"') && authFormSrc.includes('Сотрудник студии?'),
);
const adminLoginSrc = read('components/admin/admin-login-form.tsx');
check(
  'admin login links clients to the client login',
  adminLoginSrc.includes('href="/login"') && adminLoginSrc.includes('t.login.clientCabinetLink'),
);
const adminI18nSrc = read('lib/admin-i18n.ts');
check(
  'admin login cross-link copy names the client entry',
  adminI18nSrc.includes("clientCabinetLink: 'Вход для клиентов'") &&
    adminI18nSrc.includes("clientCabinetLink: 'Client sign in'"),
);

/* ------------------------------- страницы -------------------------------- */

function walk(dir: string): string[] {
  const full = new URL(`../${dir}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const entries = readdirSync(full);
  const files: string[] = [];
  for (const entry of entries) {
    const rel = `${dir}/${entry}`;
    const abs = new URL(`../${rel}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    if (statSync(abs).isDirectory()) files.push(...walk(rel));
    else if (entry.endsWith('.tsx') || entry.endsWith('.ts')) files.push(rel);
  }
  return files;
}

const sources = [...walk('app'), ...walk('components')];
/**
 * Публичная документация — единственное исключение: страницы /docs помечены
 * force-static, а серверная шапка читает cookies() и запретила бы статический
 * рендер. У всех остальных страниц клиентская шапка по-прежнему запрещена:
 * состояние входа должно приходить с сервера, без «мигания» кнопок.
 */
const CLIENT_HEADER_ALLOWED = new Set(['components/docs/PublicDocsLayout.tsx']);
const clientHeaderFiles = sources.filter(
  (file) => !CLIENT_HEADER_ALLOWED.has(file) && read(file).includes("from '@/components/site-header'"),
);
check(
  'no page renders the client site header',
  clientHeaderFiles.length === 0,
  clientHeaderFiles.join(' '),
);
check(
  'the public pages use the server header',
  ['app/page.tsx', 'app/pricing/page.tsx', 'app/en/page.tsx', 'app/ka/layout.tsx', 'components/auth/auth-screen.tsx'].every(
    (file) => read(file).includes("from '@/components/site-header-server'"),
  ),
);
const developerSrc = read('app/developer/page.tsx');
check(
  'developer page no longer forces static rendering',
  !developerSrc.includes("dynamic = 'force-static'") && developerSrc.includes('site-header-server'),
);
const publicDocsPage = exists('app/docs/page.tsx') ? read('app/docs/page.tsx') : '';
check(
  'the public docs page is a static shell, not the admin panel',
  publicDocsPage.length > 0 &&
    publicDocsPage.includes('PublicDocsLayout') &&
    publicDocsPage.includes("dynamic = 'force-static'") &&
    !publicDocsPage.includes('AdminDashboard'),
);
check(
  'the admin docs route keeps the static build-time shell',
  read('app/admin/(panel)/docs/page.tsx').includes("dynamic = 'force-static'"),
);

check('dashboard settings route exists', exists('app/dashboard/settings/page.tsx'));
check(
  'dashboard settings renders the live domain form (no redirect)',
  read('app/dashboard/settings/page.tsx').includes('AccountSettingsForm') &&
    !read('app/dashboard/settings/page.tsx').includes("redirect('/dashboard')"),
);

/* ------------------------------ админ-модель ----------------------------- */

const migration = 'supabase/migrations/022_account_role.sql';
check('account role migration exists', exists(migration));
const migrationSrc = exists(migration) ? read(migration) : '';
check(
  'migration adds the role column idempotently',
  migrationSrc.includes('add column if not exists role') && migrationSrc.includes("check (role in ('user', 'admin'))"),
);
check(
  'role migration does not grant admin access by itself',
  migrationSrc.includes('admin_token') && migrationSrc.includes('update public.accounts set role'),
);
const serverSrc = read('lib/accounts/server.ts');
check('account model reads role from Supabase', serverSrc.includes("row.role === 'admin' ? 'admin' : 'user'"));
check('account writes never include the optional role column', !serverSrc.includes('role: account.role'));

const copyRu = headerCopy('ru');
const copyEn = headerCopy('en');
check(
  'profile menu copy exists in both locales',
  copyRu.adminPanel === 'Админ-панель' &&
    copyRu.dashboard === 'Личный кабинет' &&
    copyRu.settings === 'Настройки' &&
    copyRu.signOut === 'Выйти' &&
    copyRu.login === 'Войти' &&
    copyEn.adminPanel === 'Admin panel' &&
    copyEn.signOut === 'Sign out' &&
    copyEn.login === 'Sign in',
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
