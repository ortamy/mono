/* Deep-link, CTA and dev-toggle behaviour. Untracked helper. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));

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

  async function open(url) {
    await page.goto(`${BASE}${url}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('h1', { timeout: 120000 });
    await page.waitForTimeout(700);
    return (await page.locator('h1').first().innerText()).trim();
  }

  // Enterprise deep link to settings keeps the settings tab.
  console.log('[settings deep link] h1:', await open('/dashboard/settings/'));
  console.log('[settings deep link] panel visible:', await page.evaluate(() => !document.querySelector('#panel-settings')?.hasAttribute('hidden')));
  console.log('[settings deep link] setup wizard button:', await page.getByText('Мастер настройки').count());

  // Enterprise client opening the SMB integrations deep link falls back to the console.
  console.log('[integrations deep link] h1:', await open('/dashboard/integrations/'));
  console.log('[integrations deep link] control plane mounted:', await page.locator('#panel-control-plane').count());

  // Overview → CTA → Control Plane.
  await page.locator('aside [role="tab"]').filter({ hasText: 'Обзор' }).first().click();
  await page.waitForTimeout(500);
  const overviewText = (await page.locator('#panel-overview').innerText()).slice(0, 300).replace(/\n+/g, ' | ');
  console.log('[overview] text:', overviewText);
  await page.getByRole('button', { name: 'Открыть консоль' }).click();
  await page.waitForTimeout(500);
  console.log('[overview CTA] h1:', (await page.locator('h1').first().innerText()).trim());

  // Dev toggle: account → real free plan.
  await page.locator('select').first().selectOption('account');
  await page.waitForTimeout(600);
  console.log('[dev=account] tabs:', (await page.locator('aside [role="tab"]').allInnerTexts()).map((t) => t.trim()).join(' | '));
  console.log('[dev=account] control plane mounted:', await page.locator('#panel-control-plane').count());
  console.log('[dev=account] h1:', (await page.locator('h1').first().innerText()).trim());

  // Dev toggle: back to enterprise.
  await page.locator('select').first().selectOption('enterprise');
  await page.waitForTimeout(600);
  console.log('[dev=enterprise] h1:', (await page.locator('h1').first().innerText()).trim());

  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
