/* Untracked helper: debug why /dashboard does not render the enterprise panel. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 200)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200));
  });
  page.on('response', (r) => {
    if (r.url().includes('/api/account')) console.log('RESP', r.status(), r.url());
  });

  const login = await context.request.post(`${BASE}/api/account/login`, {
    data: { email: 'demo@clinic.ge', password: 'demo-pass-123' },
  });
  const auth = await login.json();
  console.log('login:', login.status(), 'token?', Boolean(auth.token), 'account?', Boolean(auth.account), 'plan:', auth.account && auth.account.plan);

  await context.addInitScript(
    ({ token, account }) => {
      localStorage.setItem('mono.auth.token.v1', token);
      localStorage.setItem('mono.auth.account.v1', JSON.stringify(account));
      localStorage.setItem('mono.auth.mode.v1', 'server');
      localStorage.setItem('mono.dashboard.sim-plan.v1', 'enterprise');
    },
    { token: auth.token, account: auth.account },
  );

  await page.goto(`${BASE}/dashboard/`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  for (let i = 0; i < 5; i += 1) {
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      hasPanel: Boolean(document.querySelector('#panel-control-plane')),
      bodyLen: document.body.innerText.length,
      bodyHead: document.body.innerText.slice(0, 200),
      storage: {
        mode: localStorage.getItem('mono.auth.mode.v1'),
        sim: localStorage.getItem('mono.dashboard.sim-plan.v1'),
        hasToken: Boolean(localStorage.getItem('mono.auth.token.v1')),
        hasAccount: Boolean(localStorage.getItem('mono.auth.account.v1')),
      },
      url: location.href,
    }));
    console.log(`\n[t=${i}]`, JSON.stringify(info));
    if (info.hasPanel) break;
  }
  console.log('\nerrors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
