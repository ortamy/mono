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
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon|hydration/i.test(message.text())) {
      errors.push('console: ' + message.text().slice(0, 200));
    }
  });

  await page.goto(`${BASE}/admin/login/`, { waitUntil: 'load', timeout: 120000 });
  await page.fill('input[name="login"]', env.ADMIN_LOGIN);
  await page.fill('input[name="password"]', env.ADMIN_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => url.pathname.startsWith('/admin') && !url.pathname.startsWith('/admin/login'), {
      timeout: 60000,
    }),
    page.click('button[type="submit"]'),
  ]);

  await page.goto(`${BASE}/admin/agents/`, { waitUntil: 'load', timeout: 120000 });
  const graphTab = page.getByRole('button', { name: 'Граф', exact: true });
  await graphTab.first().waitFor({ timeout: 120000 });
  await graphTab.first().click();
  await page.waitForTimeout(1500);

  const snapshot = () =>
    page.evaluate(() => {
      const orch = document.querySelector('button[aria-label^="Запустить агента"]');
      const root = orch?.closest('.overflow-hidden');
      const group = root?.querySelector('[role="group"]');
      const stage = group?.parentElement;
      const sr = stage?.getBoundingClientRect();
      const all = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')];
      const cards = all.filter((b) => b.offsetWidth === 160);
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
      const svgLines = group ? [...group.querySelectorAll('svg line')] : [];
      return {
        theme: document.documentElement.dataset.theme,
        cards: cards.length,
        widths: [...new Set(rects.map((r) => Math.round(r.w)))],
        heights: [...new Set(rects.map((r) => Math.round(r.h)))],
        overlapCount,
        stageW: sr ? Math.round(sr.width) : null,
        stageH: sr ? Math.round(sr.height) : null,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        rootBg: root ? getComputedStyle(root).backgroundColor : null,
        cardBg: cards[0] ? getComputedStyle(cards[0]).backgroundColor : null,
        cardBorder: cards[0] ? getComputedStyle(cards[0]).borderTopColor : null,
        glow: root?.querySelector('button[aria-busy]') ? getComputedStyle(root.querySelector('button[aria-busy]')).boxShadow : null,
        lineWidths: [...new Set(svgLines.map((l) => getComputedStyle(l).strokeWidth))],
        stats: cards[0] ? [...cards[0].querySelectorAll('.grid > span')].map((s) => s.textContent.trim()) : null,
        footer: root?.querySelector('p[aria-live="polite"]')?.textContent ?? null,
      };
    });

  console.log('ADMIN LIGHT', JSON.stringify(await snapshot(), null, 1));

  await page.locator('button[aria-label^="Запустить агента"]').nth(1).hover();
  await page.waitForTimeout(300);
  console.log(
    'ADMIN HOVER',
    JSON.stringify(
      await page.evaluate(() => {
        const orch = document.querySelector('button[aria-label^="Запустить агента"]');
        const root = orch?.closest('.overflow-hidden');
        const group = root?.querySelector('[role="group"]');
        return {
          footer: root?.querySelector('p[aria-live="polite"]')?.textContent,
          lineWidths: [...new Set([...group.querySelectorAll('svg line')].map((l) => getComputedStyle(l).strokeWidth))],
          highlighted: [...group.querySelectorAll('svg line')].map((l) => getComputedStyle(l)).find((s) => s.strokeWidth === '0.5px')?.stroke,
        };
      }),
      null,
      1,
    ),
  );

  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await page.waitForTimeout(700);
  console.log('ADMIN DARK', JSON.stringify(await snapshot(), null, 1));

  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const mobile = await page.evaluate(() => {
    const orch = document.querySelector('button[aria-label^="Запустить агента"]');
    const root = orch?.closest('.overflow-hidden');
    const scroller = root?.querySelector('.overflow-x-auto');
    return {
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      scrollerScroll: scroller ? scroller.scrollWidth - scroller.clientWidth : null,
      cards: [...document.querySelectorAll('button[aria-label^="Запустить агента"]')].filter((b) => b.offsetWidth === 160).length,
    };
  });
  console.log('ADMIN MOBILE', JSON.stringify(mobile));

  console.log('ADMIN errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error.message);
  process.exit(1);
});
