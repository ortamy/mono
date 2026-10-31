/* Untracked helper: AA contrast audit of every text node in the control plane. */
const { chromium } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3102';

const parse = (rgb) => {
  const m = rgb.match(/[\d.]+/g);
  if (!m) return null;
  return { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] };
};
const lum = ({ r, g, b }) => {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
};

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 150)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 150));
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
  await page.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('#panel-control-plane', { timeout: 120000 });
  await page.waitForTimeout(600);

  async function audit(theme) {
    const nodes = await page.evaluate(() => {
      const root = document.querySelector('#panel-control-plane');
      const bgOf = (el) => {
        let node = el;
        while (node && node !== document.documentElement) {
          const bg = getComputedStyle(node).backgroundColor;
          const m = bg.match(/[\d.]+/g);
          if (m && (m[3] === undefined || Number(m[3]) > 0.5)) return bg;
          node = node.parentElement;
        }
        return getComputedStyle(document.body).backgroundColor;
      };
      const out = [];
      root.querySelectorAll('span, p, h3, dt, dd, li, button').forEach((el) => {
        const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
        if (!own) return;
        if (el.closest('.sr-only')) return;
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        out.push({
          text: own.slice(0, 40),
          color: cs.color,
          bg: bgOf(el),
          size: parseFloat(cs.fontSize),
          weight: Number(cs.fontWeight) || 400,
        });
      });
      return out;
    });
    const fails = [];
    for (const node of nodes) {
      const fg = parse(node.color);
      const bg = parse(node.bg);
      if (!fg || !bg) continue;
      const need = node.size >= 18.66 || (node.size >= 14 && node.weight >= 700) ? 3 : 4.5;
      const r = ratio(fg, bg);
      if (r < need) fails.push({ ...node, ratio: r, need });
    }
    console.log(`\n[${theme}] text nodes: ${nodes.length}, below AA: ${fails.length}`);
    fails.forEach((f) => console.log('  FAIL', JSON.stringify(f)));
    return { nodes: nodes.length, fails };
  }

  const light = await audit('LIGHT');
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(500);
  const dark = await audit('DARK');

  console.log('\nerrors:', errors.length ? errors : 'none');
  await browser.close();
  if (light.fails.length || dark.fails.length) process.exit(2);
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
