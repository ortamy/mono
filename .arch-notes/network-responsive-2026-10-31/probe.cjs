/* Адаптивность кольца: вписывание в поле, отсутствие прокрутки, наложения. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101/network-preview-probe/';

async function probe(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 120)));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon/i.test(message.text())) errors.push(message.text().slice(0, 120));
  });
  await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('button[aria-label^="Запустить агента"]', { timeout: 120000 });
  await page.waitForTimeout(1200);

  const result = await page.evaluate(() => {
    const all = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')];
    const cards = all.filter((b) => b.offsetWidth === 130 || b.offsetWidth === 100);
    const orch = all.find((b) => b.offsetWidth === 196);
    const group = orch?.closest('[role="group"]') ?? null;
    const field = group?.parentElement ?? null;
    const stage = field;
    const fr = field?.getBoundingClientRect();
    const sr = stage?.getBoundingClientRect();
    const rects = cards.map((b) => {
      const r = b.getBoundingClientRect();
      return {
        name: b.getAttribute('aria-label'),
        cx: r.x + r.width / 2,
        cy: r.y + r.height / 2,
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
      };
    });
    let overlapCount = 0;
    let maxOverlap = 0;
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (dx > 0 && dy > 0) {
          overlapCount += 1;
          maxOverlap = Math.max(maxOverlap, dx * dy);
          if (overlaps.length < 6) {
            overlaps.push([
              a.name.replace('Запустить агента ', ''),
              b.name.replace('Запустить агента ', ''),
              Math.round(dx),
              Math.round(dy),
              Math.round(Math.hypot(a.cx - (fr.x + fr.width / 2), a.cy - (fr.y + fr.height / 2))),
              Math.round(Math.hypot(b.cx - (fr.x + fr.width / 2), b.cy - (fr.y + fr.height / 2))),
              Math.round(((Math.atan2(a.cx - (fr.x + fr.width / 2), -(a.cy - (fr.y + fr.height / 2))) * 180) / Math.PI + 360) % 360),
              Math.round(((Math.atan2(b.cx - (fr.x + fr.width / 2), -(b.cy - (fr.y + fr.height / 2))) * 180) / Math.PI + 360) % 360),
            ]);
          }
        }
      }
    }
    const outsideField = fr
      ? rects
          .filter((r) => r.x < fr.x - 1 || r.y < fr.y - 1 || r.x + r.w > fr.x + fr.width + 1 || r.y + r.h > fr.y + fr.height + 1)
          .map((r) => r.name)
      : null;
    const ringRadius = fr
      ? Math.round(Math.hypot(rects[0]?.cx - (fr.x + fr.width / 2), rects[0]?.cy - (fr.y + fr.height / 2)))
      : null;
    // Выравнивание спиц с центрами карточек: SVG-координаты через CTM.
    const svg = field?.querySelector('svg');
    const ctm = svg?.getScreenCTM();
    let maxLineOffset = 0;
    if (svg && ctm) {
      const lines = [...svg.querySelectorAll('line')];
      for (const line of lines) {
        const x = line.x2.baseVal.value;
        const y = line.y2.baseVal.value;
        const px = ctm.a * x + ctm.c * y + ctm.e;
        const py = ctm.b * x + ctm.d * y + ctm.f;
        const nearest = Math.min(...rects.map((r) => Math.hypot(r.cx - px, r.cy - py)));
        maxLineOffset = Math.max(maxLineOffset, nearest);
      }
    }
    return {
      viewport: [window.innerWidth, window.innerHeight],
      cards: cards.length,
      cardWidths: [...new Set(rects.map((r) => Math.round(r.w)))],
      cardHeights: [...new Set(rects.map((r) => Math.round(r.h)))],
      field: fr ? { w: Math.round(fr.width), h: Math.round(fr.height) } : null,
      stage: sr ? { w: Math.round(sr.width), h: Math.round(sr.height) } : null,
      ringRadius,
      overlapCount,
      overlaps,
      maxOverlap: Math.round(maxOverlap),
      outsideField,
      pageOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      fieldScrollX: field ? field.scrollWidth - field.clientWidth : null,
      maxLineOffset: Math.round(maxLineOffset * 10) / 10,
    };
  });
  result.errors = errors;
  await context.close();
  return result;
}

(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of [
    [1280, 900],
    [1440, 900],
    [1440, 1080],
    [1280, 800],
    [390, 844],
  ]) {
    console.log(`${w}x${h}`, JSON.stringify(await probe(browser, w, h)));
  }
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
