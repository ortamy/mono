import { chromium } from 'playwright';
import { join } from 'node:path';

const BASE = 'http://localhost:3000';
const outDir = join(process.cwd(), '.arch-notes', 'ai-search-redesign');
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
await page.goto(`${BASE}/ai-search`, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await page.screenshot({ path: join(outDir, 'ru-full-light.png'), fullPage: true });
for (const id of ['problem', 'how', 'method', 'proof', 'pricing', 'faq']) {
  const el = page.locator(`#${id}`);
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const box = await el.boundingBox();
  if (box && box.height > 0) {
    await page.screenshot({
      path: join(outDir, `section-${id}.png`),
    });
  }
}
const overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
console.log(JSON.stringify(overflow));
await context.close();
await browser.close();
