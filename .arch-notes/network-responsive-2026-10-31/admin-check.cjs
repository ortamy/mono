/* Проверка графа в реальной админке: 16 worker-узлов, тема, hover, вписывание. */
const fs = require('fs');
const { chromium } = require('playwright');

function readEnv() {
  const text = fs.readFileSync('.env.local', 'utf8');
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}

(async () => {
  const env = readEnv();
  const width = Number(process.argv[2] ?? 1280);
  const height = Number(process.argv[3] ?? 900);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 160)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon|Failed to load resource/i.test(message.text())) {
      errors.push(message.text().slice(0, 160));
    }
  });

  await page.goto('http://localhost:3101/admin/login/', { waitUntil: 'load', timeout: 120000 });
  await page.fill('input[name="login"]', env.ADMIN_LOGIN ?? '');
  await page.fill('input[name="password"]', env.ADMIN_PASSWORD ?? '');
  await Promise.all([
    page.waitForURL(/\/admin\/(?!login)/, { timeout: 120000 }),
    page.click('button[type="submit"]'),
  ]);
  await page.goto('http://localhost:3101/admin/agents/', { waitUntil: 'load', timeout: 120000 });

  const graphButton = page.getByRole('button', { name: /^(Граф|Graph)$/ });
  await graphButton.waitFor({ timeout: 60000 });
  await graphButton.click();
  await page.waitForSelector('button[aria-label^="Запустить агента"]', { timeout: 60000 });
  await page.waitForTimeout(900);

  const measure = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')];
      const cards = all.filter((b) => b.offsetWidth > 80 && b.offsetWidth < 180);
      const orch = all.find((b) => b.offsetWidth === 196) ?? null;
      const group = orch?.closest('[role="group"]') ?? null;
      const field = group?.parentElement ?? null;
      const fr = field?.getBoundingClientRect();
      const rects = cards.map((b) => {
        const r = b.getBoundingClientRect();
        return { name: b.getAttribute('aria-label'), x: r.x, y: r.y, w: r.width, h: r.height };
      });
      let overlapCount = 0;
      let maxOverlap = 0;
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i];
          const b = rects[j];
          const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (dx > 0 && dy > 0) {
            overlapCount += 1;
            maxOverlap = Math.max(maxOverlap, dx * dy);
          }
        }
      }
      const outside = fr
        ? rects.filter(
            (r) =>
              r.x < fr.x - 1 ||
              r.y < fr.y - 1 ||
              r.x + r.w > fr.x + fr.width + 1 ||
              r.y + r.h > fr.y + fr.height + 1,
          ).length
        : null;
      const shell = document.querySelector('.overflow-hidden.rounded-agentos.border');
      const card = cards[0];
      return {
        count: cards.length,
        orchestrator: orch !== null,
        field: fr ? { w: Math.round(fr.width), h: Math.round(fr.height) } : null,
        card: card ? { w: Math.round(card.offsetWidth), h: Math.round(card.offsetHeight) } : null,
        overlapCount,
        maxOverlap: Math.round(maxOverlap),
        outside,
        pageOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        fieldScrollX: field ? field.scrollWidth - field.clientWidth : null,
        theme: document.documentElement.dataset.theme ?? 'light',
        colors: card
          ? {
              field: getComputedStyle(field).backgroundColor,
              card: getComputedStyle(card).backgroundColor,
              border: getComputedStyle(card).borderColor,
              glow: orch ? getComputedStyle(orch).boxShadow : null,
            }
          : null,
        shellWidth: shell ? Math.round(shell.getBoundingClientRect().width) : null,
      };
    });

  const light = await measure();

  // Тёмная тема: в админке нет переключателя, но токены висят на <html data-theme>.
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await page.waitForTimeout(400);
  const dark = await measure();

  // Hover по первому узлу: подсветка спицы и описание под графом.
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  await page.waitForTimeout(200);
  const worker = page.locator('button[aria-label^="Запустить агента"]').nth(1);
  await worker.hover({ timeout: 15000 });
  await page.waitForTimeout(300);
  const footer = await page.evaluate(() => {
    const items = [...document.querySelectorAll('[aria-live="polite"]')]
      .map((p) => p.textContent.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    return items.find((text) => text.includes('—')) ?? items[0] ?? null;
  });
  const hoveredName = footer ? footer.split('—')[0].trim() : null;

  await page.screenshot({ path: `.arch-notes/network-responsive-2026-10-31/admin-graph-${width}x${height}.png` });

  console.log(JSON.stringify({ viewport: [width, height], light, dark, hoveredName, footer, errors }, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
