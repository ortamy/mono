#!/usr/bin/env node
/**
 * verify-header-auth.mts — сквозная проверка динамической шапки.
 *
 * Что проверяется на живом сервере (локальном или продовом):
 *  1. Гость: в SSR-HTML `data-header-auth="guest"`, CTA на месте.
 *  2. Вход: /api/account/login ставит HttpOnly-куку; в СЕРВЕРНОМ HTML (до
 *     гидратации) уже `data-header-auth="user"` — это и есть проверка «нет
 *     мигания»: профиль не дорисовывается после загрузки JS.
 *  3. Аватар открывает меню: «Личный кабинет», «Настройки», «Выйти»;
 *     для обычного клиента ссылки на /admin нет.
 *  4. Админская сессия (/api/admin/login) делает шапку админской: профиль с
 *     staff-логином, корона и «Админ-панель» вместо «Войти». Это сценарий
 *     основателя: вошёл в панель — открыл публичный сайт без повторного входа.
 *     Админская сессия главнее клиентской, которая может остаться в браузере.
 *  5. Мобильный бургер: имя/почта, настройки, «Выйти»; админ-ссылки у клиента нет.
 *  6. «Выйти» очищает обе сессии: в SSR-HTML снова `guest`, кнопки вернулись,
 *     куки `mono_account` и `admin_token` удалены.
 *
 * Запуск:
 *   npx tsx scripts/verify-header-auth.mts
 *   BASE_URL=https://mono-79im.onrender.com npx tsx scripts/verify-header-auth.mts
 *
 * Креды демо-аккаунта берутся из lib/accounts/demo.ts, админские — из
 * ADMIN_LOGIN/ADMIN_PASSWORD (.env.local или окружение). Без админских кред
 * проверка админа помечается skip, остальные шаги выполняются.
 *
 * Скриншоты: tmp-shots/header-auth/*.png (в git не попадают).
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEMO_EMAIL, DEMO_PASSWORD } from '../lib/accounts/demo.ts';

/** Мини-загрузчик .env.local: Next читает его сам, а node-скрипт — нет. */
function loadEnvFile(): void {
  const path = join(process.cwd(), '.env.local');
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(raw.trim());
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2];
  }
}

loadEnvFile();

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const SHOT_DIR = join(process.cwd(), 'tmp-shots', 'header-auth');
mkdirSync(SHOT_DIR, { recursive: true });

const results: Array<{ name: string; ok: boolean; extra?: string; skipped?: boolean }> = [];
let failures = 0;

function check(name: string, ok: boolean, extra = ''): void {
  results.push({ name, ok, extra });
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok   ' : 'FAIL '}${name}${extra ? `  ${extra}` : ''}`);
}

function skip(name: string, why: string): void {
  results.push({ name, ok: true, skipped: true, extra: why });
  console.log(`skip ${name}  ${why}`);
}

async function main(): Promise<void> {
  console.log(`header auth verify → ${BASE_URL}\n`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`);
  });

  try {
    /* ------------------------------- гость ------------------------------- */

    const guestHtml = await (await context.request.get('/')).text();
    check('guest SSR: data-header-auth="guest"', guestHtml.includes('data-header-auth="guest"'));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header[data-header-auth="guest"]');
    const guestCta = page.locator('header').getByText('Проверить сайт').first();
    check('guest header shows the CTA', await guestCta.isVisible());
    await page.screenshot({ path: join(SHOT_DIR, '01-guest-desktop.png'), fullPage: false });

    /* -------------------------------- вход ------------------------------- */

    const login = await context.request.post('/api/account/login/', {
      data: { email: DEMO_EMAIL, password: DEMO_PASSWORD },
    });
    check('demo login returns 200', login.status() === 200, String(login.status()));
    const setCookie = login.headersArray().filter((header) => header.name.toLowerCase() === 'set-cookie').map((header) => header.value).join('; ');
    check('login sets the HttpOnly session cookie', /mono_account=/.test(setCookie) && /HttpOnly/i.test(setCookie));

    // Ключевая проверка SSR: HTML, полученный без исполнения JS браузером.
    const userHtml = await (await context.request.get('/')).text();
    check('signed-in SSR: data-header-auth="user"', userHtml.includes('data-header-auth="user"'));
    check(
      'signed-in SSR contains the profile button and no login CTA swap',
      userHtml.includes('aria-haspopup="menu"') && userHtml.includes('Меню профиля'),
    );

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header[data-header-auth="user"]');
    const avatar = page.locator('header button[aria-haspopup="menu"]');
    check('avatar button is visible', await avatar.isVisible());
    check('regular user avatar has no admin marker', (await avatar.getAttribute('data-admin')) === null);

    await avatar.click();
    const menu = page.locator('#header-user-menu');
    await menu.waitFor({ state: 'visible' });
    check('profile dropdown opens', await menu.isVisible());
    check('dropdown has the dashboard item', (await menu.getByRole('menuitem', { name: 'Личный кабинет' }).count()) === 1);
    check('dropdown has the settings item', (await menu.getByRole('menuitem', { name: 'Настройки' }).count()) === 1);
    check('dropdown has the sign out item', (await menu.getByRole('menuitem', { name: 'Выйти' }).count()) === 1);
    check('regular client has no admin item', (await menu.getByRole('menuitem', { name: 'Админ-панель' }).count()) === 0);
    const settingsHref = await menu.getByRole('menuitem', { name: 'Настройки' }).getAttribute('href');
    check('settings link points to /dashboard/settings', settingsHref === '/dashboard/settings/', settingsHref ?? '');
    await page.screenshot({ path: join(SHOT_DIR, '02-user-menu-desktop.png'), fullPage: false });

    // Escape закрывает меню и возвращает фокус на аватар.
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });
    check('Escape closes the dropdown', (await menu.count()) === 0);

    /* -------------------------------- мобильный -------------------------------- */

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header[data-header-auth="user"]');
    await page.getByRole('button', { name: 'Открыть меню' }).click();
    const dialog = page.locator('#site-menu');
    await dialog.waitFor({ state: 'visible' });
    // Меню открывается с transition opacity 0→1. Скриншот и проверки — только
    // после того, как панель стала непрозрачной, иначе под ней видна страница.
    await page.waitForFunction(() => {
      const el = document.querySelector('#site-menu');
      return !!el && getComputedStyle(el).opacity === '1';
    });
    const mobileAccount = dialog.locator('[data-account-block="mobile"]');
    check('mobile menu shows the account name', await mobileAccount.getByText('Dental House Tbilisi').isVisible());
    check('mobile menu shows the account email', await mobileAccount.getByText(DEMO_EMAIL).isVisible());
    check('mobile menu has settings', (await mobileAccount.getByRole('link', { name: 'Настройки' }).count()) === 1);
    check('mobile menu has sign out', (await mobileAccount.getByRole('button', { name: 'Выйти' }).count()) === 1);
    await page.screenshot({ path: join(SHOT_DIR, '03-user-menu-mobile.png'), fullPage: false });
    await page.getByRole('button', { name: 'Закрыть меню' }).click();

    /* --------------- админская сессия показывает админа --------------- */

    const adminLogin = process.env.ADMIN_LOGIN;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminLogin || !adminPassword) {
      skip('admin session header', 'ADMIN_LOGIN/ADMIN_PASSWORD не заданы');
    } else {
      const admin = await context.request.post('/api/admin/login/', {
        data: { login: adminLogin, password: adminPassword },
      });
      check('admin login returns 200', admin.status() === 200, String(admin.status()));

      // Главный сценарий: вход в /admin, затем публичная страница. В первом
      // HTML уже профиль администратора, а не кнопка «Войти».
      const adminHtml = await (await context.request.get('/')).text();
      check('admin session SSR: data-header-auth="admin"', adminHtml.includes('data-header-auth="admin"'));
      check(
        'admin session SSR renders the profile instead of the login button',
        adminHtml.includes('aria-haspopup="menu"'),
      );

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('header[data-header-auth="admin"]');
      const adminAvatar = page.locator('header button[aria-haspopup="menu"]');
      check('admin avatar is visible', await adminAvatar.isVisible());
      check('admin avatar carries the admin marker', (await adminAvatar.getAttribute('data-admin')) === 'true');

      await adminAvatar.click();
      const adminMenu = page.locator('#header-user-menu');
      await adminMenu.waitFor({ state: 'visible' });
      check(
        'admin menu leads to the admin panel',
        (await adminMenu.getByRole('menuitem', { name: 'Админ-панель' }).count()) === 1,
      );
      // Почты у staff-сессии нет: логин печатается один раз — как имя.
      check(
        'admin menu prints the staff login once',
        (await adminMenu.getByText(adminLogin, { exact: true }).count()) === 1,
      );
      await page.screenshot({ path: join(SHOT_DIR, '04-admin-header.png'), fullPage: false });
      await page.keyboard.press('Escape');
      await adminMenu.waitFor({ state: 'detached' });

      // Положительный путь по accounts.role требует SQL-назначения роли в базе:
      // отдельного API для этого нет, поэтому здесь он не проверяется.
      skip('account-role header', 'нужен accounts.role=admin в базе');
    }

    /* -------------------------------- выход -------------------------------- */

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header[data-header-auth]');
    const trigger = page.locator('header button[aria-haspopup="menu"]');
    await trigger.click();
    await page.locator('#header-user-menu').waitFor({ state: 'visible' });

    // Клик по «Выйти» сразу убирает аватар, но HTTP-выход завершается чуть
    // позже. Ждём именно ответ роута: иначе проверка куки гоняется с запросом.
    const logoutResponse = page.waitForResponse(
      (response) => response.url().includes('/api/account/logout') && response.status() === 200,
      { timeout: 15_000 },
    );
    await page.locator('#header-user-menu').getByRole('menuitem', { name: 'Выйти' }).click();
    await logoutResponse;

    await page.waitForSelector('header[data-header-auth="guest"]', { timeout: 15_000 });
    check('sign out returns the guest header', (await page.locator('header[data-header-auth="guest"]').count()) === 1);
    const afterLogoutHtml = await (await context.request.get('/')).text();
    check('sign out SSR: back to data-header-auth="guest"', afterLogoutHtml.includes('data-header-auth="guest"'));
    check('CTA is back after sign out', await page.locator('header').getByText('Проверить сайт').first().isVisible());
    const cookies = await context.cookies(BASE_URL);
    check('session cookie is gone after sign out', cookies.every((cookie) => cookie.name !== 'mono_account'));
    check('admin cookie is gone after sign out', cookies.every((cookie) => cookie.name !== 'admin_token'));
    await page.screenshot({ path: join(SHOT_DIR, '05-after-logout.png'), fullPage: false });

    /* ------------------------------- отчёт -------------------------------- */

    console.log(`\n${results.length - failures} passed, ${failures} failed`);
    console.log(`screenshots: ${SHOT_DIR}`);
    console.log(JSON.stringify({ base: BASE_URL, failures, consoleErrors }));
    if (failures > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
