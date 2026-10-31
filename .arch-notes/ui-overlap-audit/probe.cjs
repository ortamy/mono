/* Untracked audit probe: measures real computed typography in the dashboard. */
const { chromium } = require('playwright');
const path = require('path');

const BASE = 'http://localhost:3101';
const OUT = __dirname;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));

  const login = await context.request.post(`${BASE}/api/account/login`, {
    data: { email: 'demo@clinic.ge', password: 'demo-pass-123' },
  });
  console.log('login:', login.status());
  const auth = await login.json();
  if (!auth.token) {
    console.log('LOGIN BODY:', JSON.stringify(auth).slice(0, 400));
    process.exit(2);
  }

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
  await page.waitForSelector('h1', { timeout: 60000 });
  await page.waitForTimeout(800);

  const tabs = await page.locator('aside [role="tab"]').allInnerTexts();
  console.log('tabs:', tabs.map((t) => t.trim()).join(' | '));

  const measure = async (selector, label) => {
    const data = await page.locator(selector).evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return {
          text: (node.textContent || '').trim().slice(0, 60),
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          fontWeight: style.fontWeight,
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
          overflow: node.scrollWidth > node.clientWidth + 1,
        };
      }),
    );
    console.log(`\n[${label}] ${selector}`);
    for (const row of data) console.log(' ', JSON.stringify(row));
    return data;
  };

  await measure('h1', 'dashboard h1');

  // Enterprise · Агенты
  const agentsTab = page.locator('aside [role="tab"]', { hasText: 'Агенты' }).first();
  if (await agentsTab.count()) {
    await agentsTab.click();
    await page.waitForTimeout(600);
  }
  await measure('#panel-agents h2', 'enterprise agents h2');
  await measure('#panel-agents p', 'enterprise agents p');
  const cards = await page.locator('#panel-agents section').evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { text: (n.textContent || '').trim().slice(0, 50), top: Math.round(r.top), height: Math.round(r.height) };
    }),
  );
  console.log('\n[enterprise agent cards]', JSON.stringify(cards, null, 1));
  await page.screenshot({ path: path.join(OUT, 'agents-light.png') });
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(300);
  await measure('#panel-agents h2', 'enterprise agents h2 (dark)');
  await page.screenshot({ path: path.join(OUT, 'agents-dark.png') });

  // Enterprise · Обзор / Проекты
  for (const name of ['Обзор', 'Проекты']) {
    const tab = page.locator('aside [role="tab"]', { hasText: name }).first();
    if (await tab.count()) {
      await tab.click();
      await page.waitForTimeout(500);
      await measure('h1', `enterprise ${name} h1`);
      await measure('h2', `enterprise ${name} h2`);
    }
  }

  // Marketing page sample (light theme again)
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(200);
  for (const route of ['/', '/pricing', '/contact', '/terms']) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForTimeout(400);
    await measure('h1', `marketing ${route} h1`);
    await measure('h2', `marketing ${route} h2`);
  }

  console.log('\npage errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
