/* Untracked helper: checks the adaptive control plane in both themes. */
const { chromium } = require('playwright');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:3102';
const OUT = __dirname;

const luminance = (rgb) => {
  const [r, g, b] = rgb.match(/\d+/g).slice(0, 3).map(Number).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
};

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message.slice(0, 200)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200));
  });

  const login = await context.request.post(`${BASE}/api/account/login`, {
    data: { email: 'demo@clinic.ge', password: 'demo-pass-123' },
  });
  console.log('login status:', login.status());
  const auth = await login.json();
  if (!auth.token) throw new Error('no token: ' + JSON.stringify(auth).slice(0, 200));

  await context.addInitScript(
    ({ token, account }) => {
      localStorage.setItem('mono.auth.token.v1', token);
      localStorage.setItem('mono.auth.account.v1', JSON.stringify(account));
      localStorage.setItem('mono.auth.mode.v1', 'server');
      localStorage.setItem('mono.dashboard.sim-plan.v1', 'enterprise');
    },
    { token: auth.token, account: auth.account },
  );

  await page.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('#panel-control-plane', { timeout: 120000 });
  await page.waitForTimeout(800);

  const panel = page.locator('#panel-control-plane');

  async function audit(label) {
    const data = await panel.evaluate((root) => {
      const section = root.querySelector('section[aria-labelledby="control-plane-title"]');
      const ol = section.querySelector('ol[aria-label]');
      const approve = [...section.querySelectorAll('button')].find((b) => b.getAttribute('type') === 'button');
      const muted = section.querySelector('p.text-agentos-muted, p[class*="text-agentos-muted"]');
      const bg = (el) => (el ? getComputedStyle(el).backgroundColor : null);
      const fg = (el) => (el ? getComputedStyle(el).color : null);
      return {
        htmlTheme: document.documentElement.getAttribute('data-theme'),
        innerDarkScopes: section.querySelectorAll('[data-theme], .agentos-dark-scope').length,
        sectionBg: bg(section),
        sectionFg: fg(section),
        terminalBg: bg(ol),
        terminalFg: fg(ol.querySelector('span[class*="text-agentos-muted"]') || ol),
        approveBg: bg(approve),
        approveFg: fg(approve),
        approveText: approve ? approve.textContent.trim() : null,
        mutedFg: fg(muted),
        pendingPill: section.querySelector('[class*="rounded-full"][class*="border"]')?.className.slice(0, 160),
        overflow: Math.max(0, section.scrollWidth - section.clientWidth),
        panelHeight: Math.round(section.getBoundingClientRect().height),
      };
    });
    if (data.mutedFg && data.sectionBg) data.mutedContrast = contrast(data.mutedFg, data.sectionBg);
    if (data.approveBg && data.approveFg) data.approveContrast = contrast(data.approveFg, data.approveBg);
    if (data.terminalBg && data.terminalFg) data.terminalContrast = contrast(data.terminalFg, data.terminalBg);
    console.log(`\n[${label}]`, JSON.stringify(data, null, 2));
    return data;
  }

  // Light theme is the default on <html>.
  const light = await audit('LIGHT 1280');
  await panel.screenshot({ path: path.join(OUT, 'cp-light.png') });

  // Toggle to dark through the dashboard header switch.
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(400);
  const dark = await audit('DARK 1280');
  await panel.screenshot({ path: path.join(OUT, 'cp-dark.png') });

  // Back to light, then mobile width.
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const mobile = await panel.evaluate((root) => {
    const section = root.querySelector('section[aria-labelledby="control-plane-title"]');
    return {
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      sectionOverflow: Math.max(0, section.scrollWidth - section.clientWidth),
      sectionWidth: Math.round(section.getBoundingClientRect().width),
    };
  });
  console.log('\n[MOBILE 390]', JSON.stringify(mobile));
  await page.locator('#panel-control-plane').screenshot({ path: path.join(OUT, 'cp-mobile-light.png') });

  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(400);
  await page.locator('#panel-control-plane').screenshot({ path: path.join(OUT, 'cp-mobile-dark.png') });

  // Approve interaction still works in light and dark.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  const approveButtons = page.getByRole('button', { name: /Approve|Одобрить/ });
  const before = await approveButtons.count();
  if (before > 0) {
    await approveButtons.first().click();
    await page.waitForTimeout(200);
  }
  console.log('\n[INTERACTION] approve buttons before:', before, '| after:', await approveButtons.count());

  console.log('\npage errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
