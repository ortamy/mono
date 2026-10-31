/* Проверка графа Agent Network: темы, метрики, наложения карточек, hover. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3000/network-preview/';
const OUT = __dirname;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 250)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('console: ' + message.text().slice(0, 250));
  });

  await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('button[aria-label^="Запустить агента"]', { timeout: 120000 });
  await page.waitForTimeout(1800);

  const snapshot = () =>
    page.evaluate(() => {
      const buttons = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')];
      const cards = buttons.filter((b) => b.offsetWidth === 160);
      const rects = cards.map((b) => {
        const r = b.getBoundingClientRect();
        return { name: b.getAttribute('aria-label'), x: r.x, y: r.y, w: r.width, h: r.height };
      });
      let overlapCount = 0;
      const overlaps = [];
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i];
          const b = rects[j];
          const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (dx > 0 && dy > 0) {
            overlapCount += 1;
            if (overlaps.length < 4) overlaps.push([a.name, b.name, Math.round(dx), Math.round(dy)]);
          }
        }
      }
      const group = document.querySelector('[role="group"]');
      const stage = group?.parentElement;
      const root = document.querySelector('main > div > div');
      const orchestrator = buttons.find((b) => Math.round(b.getBoundingClientRect().width) === 196);
      return {
        theme: document.documentElement.dataset.theme,
        cards: cards.length,
        widths: [...new Set(rects.map((r) => Math.round(r.w)))],
        heights: [...new Set(rects.map((r) => Math.round(r.h)))],
        overlapCount,
        overlaps,
        stageW: stage ? Math.round(stage.getBoundingClientRect().width) : null,
        stageH: stage ? Math.round(stage.getBoundingClientRect().height) : null,
        stageFitsCards:
          stage && rects.length
            ? rects.every((r) => {
                const sr = stage.getBoundingClientRect();
                return r.x >= sr.x - 1 && r.y >= sr.y - 1 && r.x + r.w <= sr.x + sr.w + 1 && r.y + r.h <= sr.y + sr.h + 1;
              })
            : null,
        outsideStage:
          stage && rects.length
            ? rects
                .filter((r) => {
                  const sr = stage.getBoundingClientRect();
                  return r.x < sr.x - 1 || r.y < sr.y - 1 || r.x + r.w > sr.x + sr.w + 1 || r.y + r.h > sr.y + sr.h + 1;
                })
                .map((r) => r.name)
            : null,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        rootBg: root ? getComputedStyle(root).backgroundColor : null,
        cardBg: cards[0] ? getComputedStyle(cards[0]).backgroundColor : null,
        cardBorder: cards[0] ? getComputedStyle(cards[0]).borderTopColor : null,
        cardInk: cards[0] ? getComputedStyle(cards[0]).color : null,
        lineStroke: document.querySelector('svg line') ? getComputedStyle(document.querySelector('svg line')).stroke : null,
        lineWidths: [...new Set([...document.querySelectorAll('svg line')].map((l) => getComputedStyle(l).strokeWidth))],
        glow: orchestrator ? getComputedStyle(orchestrator).boxShadow : null,
      };
    });

  const light = await snapshot();
  console.log('LIGHT', JSON.stringify(light, null, 1));
  await page.screenshot({ path: `${OUT}/network-light.png`, fullPage: true });

  // Hover a worker: footer description and thicker ink spoke.
  const worker = 'Запустить агента Агент 2';
  await page.locator(`button[aria-label="${worker}"]`).hover();
  await page.waitForTimeout(300);
  const hovered = await page.evaluate(() => ({
    footer: document.querySelector('p[aria-live="polite"]')?.textContent,
    widths: [...new Set([...document.querySelectorAll('svg line')].map((l) => getComputedStyle(l).strokeWidth))],
    highlightedColor: [...document.querySelectorAll('svg line')]
      .map((l) => getComputedStyle(l))
      .find((s) => s.strokeWidth === '0.5px')?.stroke,
    cardBorder: getComputedStyle(document.querySelector('button[aria-label="Запустить агента Агент 2"]')).borderTopColor,
  }));
  console.log('HOVER', JSON.stringify(hovered, null, 1));

  // Dark theme.
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await page.waitForTimeout(400);
  const dark = await snapshot();
  console.log('DARK', JSON.stringify(dark, null, 1));
  await page.screenshot({ path: `${OUT}/network-dark.png`, fullPage: true });

  // Back to light + mobile containment.
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await mobile.waitForSelector('button[aria-label^="Запустить агента"]', { timeout: 120000 });
  await mobile.waitForTimeout(600);
  const mobileInfo = await mobile.evaluate(() => {
    const root = document.querySelector('main > div > div');
    const scroller = root?.querySelector('.overflow-x-auto');
    return {
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      scrollerScroll: scroller ? scroller.scrollWidth - scroller.clientWidth : null,
      scrollerWidth: scroller ? Math.round(scroller.clientWidth) : null,
      rootWidth: root ? Math.round(root.getBoundingClientRect().width) : null,
    };
  });
  console.log('MOBILE', JSON.stringify(mobileInfo));
  await mobile.screenshot({ path: `${OUT}/network-mobile.png`, fullPage: false });
  await mobile.close();

  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
