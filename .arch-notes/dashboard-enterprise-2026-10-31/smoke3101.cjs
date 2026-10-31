/* Smokes the tier-based dashboard in the running dev server. Untracked helper. */
const { chromium } = require('playwright');
const path = require('path');

const BASE = 'http://localhost:3101';
const OUT = __dirname;

const log = (...args) => console.log(...args);

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 300)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('console: ' + message.text().slice(0, 300));
  });

  const login = await context.request.post(`${BASE}/api/account/login`, {
    data: { email: 'demo@clinic.ge', password: 'demo-pass-123' },
  });
  log('login status:', login.status());
  const auth = await login.json();
  if (!auth.token) throw new Error('no token: ' + JSON.stringify(auth).slice(0, 300));

  await context.addInitScript(
    ({ token, account }) => {
      localStorage.setItem('mono.auth.token.v1', token);
      localStorage.setItem('mono.auth.account.v1', JSON.stringify(account));
      localStorage.setItem('mono.auth.mode.v1', 'server');
    },
    { token: auth.token, account: auth.account },
  );

  async function openDashboard(label) {
    await page.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 120000 });
    try {
      await page.waitForSelector('h1', { timeout: 60000 });
    } catch (error) {
      console.log('URL at failure:', page.url());
      console.log('BODY:', (await page.locator('body').innerText()).slice(0, 800));
      console.log('ERRORS:', errors);
      throw error;
    }
    await page.waitForTimeout(900);
    log(`\n[${label}] h1:`, (await page.locator('h1').first().innerText()).trim());
    const tabs = await page.locator('aside [role="tab"]').allInnerTexts();
    log(`[${label}] sidebar tabs:`, tabs.map((tab) => tab.trim()).join(' | '));
    log(`[${label}] control-plane panel mounted:`, await page.locator('#panel-control-plane').count());
  }

  // ---------- SMB (real plan = free) ----------
  await openDashboard('SMB');
  log('[SMB] HITL text present:', await page.getByText('HITL Gate', { exact: true }).count());
  log('[SMB] dev toggle present:', await page.locator('select[aria-label]').count());
  const darkBefore = await page.locator('html').getAttribute('data-theme');
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(250);
  const darkAfter = await page.locator('html').getAttribute('data-theme');
  log('[SMB] theme toggle:', darkBefore, '->', darkAfter);
  await page.screenshot({ path: path.join(OUT, 'smb-dark.png'), fullPage: false });
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, 'smb-light.png'), fullPage: false });

  // ---------- Enterprise (simulated) ----------
  await page.evaluate(() => localStorage.setItem('mono.dashboard.sim-plan.v1', 'enterprise'));
  await openDashboard('ENTERPRISE');
  log('[ENT] HITL text present:', await page.getByText('HITL Gate', { exact: true }).count());
  log('[ENT] terminal title present:', await page.getByText('РўРµСЂРјРёРЅР°Р»', { exact: true }).count());
  log('[ENT] console dark scope:', await page.locator('.agentos-dark-scope').count());
  await page.screenshot({ path: path.join(OUT, 'ent-light.png'), fullPage: false });

  // Theme toggle still works with the enterprise shell.
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(300);
  log('[ENT] data-theme:', await page.locator('html').getAttribute('data-theme'));
  await page.screenshot({ path: path.join(OUT, 'ent-dark.png'), fullPage: false });

  // HITL approve в†’ status changes.
  const before = await page.getByRole('button', { name: 'РћРґРѕР±СЂРёС‚СЊ' }).count();
  if (before > 0) {
    await page.getByRole('button', { name: 'РћРґРѕР±СЂРёС‚СЊ' }).first().click();
    await page.waitForTimeout(200);
    log('[ENT] approve buttons before/after:', before, await page.getByRole('button', { name: 'РћРґРѕР±СЂРёС‚СЊ' }).count());
    log('[ENT] approved label count:', await page.getByText('РћРґРѕР±СЂРµРЅРѕ', { exact: true }).count());
  }

  // Navigate the enterprise tabs.
  for (const name of ['РђРіРµРЅС‚С‹', 'РџСЂРѕРµРєС‚С‹', 'РћР±Р·РѕСЂ']) {
    await page.locator('aside [role="tab"]', { hasText: name }).first().click();
    await page.waitForTimeout(350);
    log(`[ENT] tab "${name}" -> h1:`, (await page.locator('h1').first().innerText()).trim());
  }

  // ---------- Mobile ----------
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 120000 });
  await mobile.waitForSelector('h1', { timeout: 120000 });
  await mobile.waitForTimeout(900);
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  log('\n[MOBILE] horizontal overflow px:', overflow);
  log('[MOBILE] h1:', (await mobile.locator('h1').first().innerText()).trim());
  await mobile.screenshot({ path: path.join(OUT, 'ent-mobile.png'), fullPage: false });
  await mobile.close();

  // ---------- Back to free ----------
  await page.evaluate(() => localStorage.setItem('mono.dashboard.sim-plan.v1', 'free'));
  await openDashboard('SIMULATED FREE');
  log('[FREE] HITL text present:', await page.getByText('HITL Gate', { exact: true }).count());

  log('\npage errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});

