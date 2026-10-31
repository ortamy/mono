const fs = require('fs');
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101';

function readEnv() {
  const raw = fs.readFileSync('.env.local', 'utf8');
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return env;
}

(async () => {
  const env = readEnv();
  console.log('1 env ok');
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon|hydration/i.test(message.text())) {
      errors.push('console: ' + message.text().slice(0, 200));
    }
  });
  console.log('2 browser ok');

  await page.goto(`${BASE}/admin/login/`, { waitUntil: 'load', timeout: 120000 });
  console.log('3 login page');
  await page.fill('input[name="login"]', env.ADMIN_LOGIN);
  await page.fill('input[name="password"]', env.ADMIN_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => url.pathname.startsWith('/admin') && !url.pathname.startsWith('/admin/login'), {
      timeout: 60000,
    }),
    page.click('button[type="submit"]'),
  ]);
  console.log('4 logged in', page.url());

  await page.goto(`${BASE}/admin/agents/`, { waitUntil: 'load', timeout: 120000 });
  console.log('5 agents page loaded');
  const graphTab = page.getByRole('button', { name: 'Граф', exact: true });
  await graphTab.first().waitFor({ timeout: 120000 });
  console.log('6 graph tab found');
  await graphTab.first().click();
  await page.waitForTimeout(3000);
  console.log('7 graph clicked');

  const info = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')];
    const cards = buttons.filter((b) => b.offsetWidth === 160);
    const rects = cards.map((b) => {
      const r = b.getBoundingClientRect();
      return { name: b.getAttribute('aria-label'), x: r.x, y: r.y, w: r.width, h: r.height };
    });
    let overlapCount = 0;
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (dx > 0 && dy > 0) overlapCount += 1;
      }
    }
    const group = document.querySelector('[role="group"]');
    const stage = group?.parentElement;
    const sr = stage?.getBoundingClientRect();
    const root = group?.closest('.overflow-hidden');
    return {
      theme: document.documentElement.dataset.theme,
      cards: cards.length,
      widths: [...new Set(rects.map((r) => Math.round(r.w)))],
      heights: [...new Set(rects.map((r) => Math.round(r.h)))],
      overlapCount,
      stageW: sr ? Math.round(sr.width) : null,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      outside: cards
        .map((b) => {
          const r = b.getBoundingClientRect();
          return {
            n: b.getAttribute('aria-label'),
            out: sr ? r.x < sr.x - 1 || r.y < sr.y - 1 || r.x + r.width > sr.x + sr.width + 1 || r.y + r.height > sr.y + sr.height + 1 : false,
          };
        })
        .filter((x) => x.out)
        .map((x) => x.n),
      rootBg: root ? getComputedStyle(root).backgroundColor : null,
      cardBg: cards[0] ? getComputedStyle(cards[0]).backgroundColor : null,
      firstStats: cards[0]
        ? [...cards[0].querySelectorAll('.grid > span')].map((s) => s.textContent.trim())
        : null,
    };
  });
  console.log('8 INFO', JSON.stringify(info, null, 1));

  await page.locator('button[aria-label^="Запустить агента"]').nth(1).hover();
  await page.waitForTimeout(300);
  const hovered = await page.evaluate(() => ({
    footer: document.querySelector('p[aria-live="polite"]')?.textContent,
    lineWidths: [...new Set([...document.querySelectorAll('svg line')].map((l) => getComputedStyle(l).strokeWidth))],
  }));
  console.log('9 HOVER', JSON.stringify(hovered, null, 1));

  const themeToggle = page.locator('button[data-theme-current]').first();
  console.log('10 toggle count', await themeToggle.count());
  await themeToggle.click();
  await page.waitForTimeout(900);
  const dark = await page.evaluate(() => {
    const group = document.querySelector('[role="group"]');
    const root = group?.closest('.overflow-hidden');
    const cards = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')].filter((b) => b.offsetWidth === 160);
    const orch = document.querySelector('button[aria-label^="Запустить агента"]');
    return {
      theme: document.documentElement.dataset.theme,
      rootBg: root ? getComputedStyle(root).backgroundColor : null,
      cardBg: cards[0] ? getComputedStyle(cards[0]).backgroundColor : null,
      glow: orch ? getComputedStyle(orch).boxShadow : null,
      lineWidths: [...new Set([...document.querySelectorAll('svg line')].map((l) => getComputedStyle(l).strokeWidth))],
    };
  });
  console.log('11 DARK', JSON.stringify(dark, null, 1));
  await page.screenshot({ path: `${__dirname}/admin-network-dark.png`, fullPage: true });
  console.log('12 shot ok');

  await themeToggle.click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${__dirname}/admin-network-light.png`, fullPage: true });
  console.log('13 light shot ok');

  console.log('errors:', errors.length ? errors : 'none');
  await browser.close();
  console.log('14 done');
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
