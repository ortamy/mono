/* Layout/token/contrast checks for the enterprise dashboard. Untracked helper. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const login = await context.request.post(`${BASE}/api/account/login`, {
    data: { email: 'demo@clinic.ge', password: 'demo-pass-123' },
  });
  const auth = await login.json();
  await context.addInitScript(
    ({ token, account }) => {
      localStorage.setItem('mono.auth.token.v1', token);
      localStorage.setItem('mono.auth.account.v1', JSON.stringify(account));
      localStorage.setItem('mono.auth.mode.v1', 'server');
      localStorage.setItem('mono.dashboard.sim-plan.v1', 'enterprise');
    },
    { token: auth.token, account: auth.account },
  );

  await page.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#panel-control-plane', { timeout: 120000 });
  await page.waitForTimeout(600);

  const styles = await page.evaluate(() => {
    const consoleEl = document.querySelector('#panel-control-plane section');
    const hitl = [...document.querySelectorAll('#panel-control-plane h3')].find((h) => h.textContent === 'HITL Gate');
    const card = hitl?.closest('div[class*="rounded-agentos"]');
    const approve = [...document.querySelectorAll('#panel-control-plane button')].find((b) => b.textContent === 'Одобрить');
    const terminal = document.querySelector('#panel-control-plane ol');
    const footer = document.querySelector('footer');
    const pick = (el) => (el ? getComputedStyle(el) : null);
    const consoleStyle = pick(consoleEl);
    const approveStyle = pick(approve);
    return {
      consoleBg: consoleStyle?.backgroundColor,
      consoleColor: consoleStyle?.color,
      consoleRadius: consoleStyle?.borderRadius,
      consoleScroll: consoleEl ? [consoleEl.scrollWidth, consoleEl.clientWidth] : null,
      hitlCardBg: card ? getComputedStyle(card).backgroundColor : null,
      approveBg: approveStyle?.backgroundColor,
      approveColor: approveStyle?.color,
      approveWhiteSpace: approveStyle?.whiteSpace,
      terminalColor: terminal ? getComputedStyle(terminal).color : null,
      footerText: footer?.innerText,
      headerExists: Boolean(document.querySelector('header h1')),
      consoleButtons: [...document.querySelectorAll('#panel-control-plane button')].map((b) => ({
        text: b.textContent,
        whiteSpace: getComputedStyle(b).whiteSpace,
        height: b.getBoundingClientRect().height,
      })),
    };
  });
  console.log(JSON.stringify(styles, null, 2));

  // Language switch: enterprise copy must be complete in English too.
  await page.getByRole('group', { name: 'Язык интерфейса' }).getByRole('button', { name: 'EN' }).click();
  await page.waitForTimeout(500);
  const english = await page.evaluate(() => ({
    h1: document.querySelector('h1')?.textContent,
    tabs: [...document.querySelectorAll('aside [role="tab"]')].map((el) => el.textContent.trim()),
    hitl: [...document.querySelectorAll('#panel-control-plane h3')].map((el) => el.textContent),
    buttons: [...document.querySelectorAll('#panel-control-plane button')].map((el) => el.textContent),
    devOptions: [...document.querySelectorAll('select option')].map((el) => el.textContent),
  }));
  console.log('ENGLISH', JSON.stringify(english, null, 2));

  // Settings must still render inside enterprise mode.
  await page.locator('aside [role="tab"]').filter({ hasText: 'Settings' }).first().click();
  await page.waitForTimeout(400);
  const settings = await page.evaluate(() => ({
    h1: document.querySelector('h1')?.textContent,
    settingsVisible: !document.querySelector('#panel-settings')?.hasAttribute('hidden'),
    controlPlaneHidden: document.querySelector('#panel-control-plane')?.hasAttribute('hidden'),
    inputs: document.querySelectorAll('#panel-settings input').length,
  }));
  console.log('SETTINGS', JSON.stringify(settings));

  // Mobile console geometry.
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 120000 });
  await mobile.waitForSelector('#panel-control-plane', { timeout: 120000 });
  await mobile.waitForTimeout(500);
  const mobileLayout = await mobile.evaluate(() => {
    const consoleEl = document.querySelector('#panel-control-plane section');
    const cards = [...document.querySelectorAll('#panel-control-plane div[class*="rounded-agentos border"]')];
    return {
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      consoleOverflow: consoleEl ? consoleEl.scrollWidth - consoleEl.clientWidth : null,
      consoleWidth: consoleEl?.getBoundingClientRect().width,
      consoleLeft: consoleEl?.getBoundingClientRect().left,
      cardWidths: cards.slice(0, 4).map((el) => Math.round(el.getBoundingClientRect().width)),
      devToggleVisible: Boolean(document.querySelector('select')),
    };
  });
  console.log('MOBILE', JSON.stringify(mobileLayout));

  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
