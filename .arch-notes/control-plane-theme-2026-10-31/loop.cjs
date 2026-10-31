/* Untracked helper: measure /dashboard document reload loop without interaction. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101';

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const navs = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navs.push(Date.now());
  });
  page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 120)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('console', m.text().slice(0, 120));
  });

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

  await page.goto(`${BASE}/dashboard/`, { waitUntil: 'commit', timeout: 180000 });
  const start = Date.now();
  await page.waitForTimeout(10000);
  console.log('navigations in 10s:', navs.length);
  console.log('offsets ms:', navs.map((t) => t - start).join(', '));
  await page.screenshot({ path: require('path').join(__dirname, 'loop-shot.png') });
  console.log('final url:', page.url());
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
