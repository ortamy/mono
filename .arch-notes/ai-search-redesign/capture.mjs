import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'http://localhost:3000';
const outDir = join(process.cwd(), '.arch-notes', 'ai-search-redesign');
mkdirSync(outDir, { recursive: true });

const cases = [
  { route: '/ai-search', lang: 'ru' },
  { route: '/en/ai-search', lang: 'en' },
];
const viewports = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
];
const themes = ['light', 'dark'];

const browser = await chromium.launch();
const report = [];
const consoleErrors = [];

for (const c of cases) {
  for (const vp of viewports) {
    for (const theme of themes) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await context.addInitScript((t) => {
        window.localStorage.setItem('mono-theme', t);
      }, theme);
      const page = await context.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(`${c.route} ${vp.name} ${theme}: ${msg.text()}`);
      });
      page.on('pageerror', (err) => consoleErrors.push(`${c.route} ${vp.name} ${theme}: ${err.message}`));
      await page.goto(`${BASE}${c.route}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);

      const file = join(outDir, `${c.lang}-${vp.name}-${theme}.png`);
      await page.screenshot({ path: file });

      const metrics = await page.evaluate(() => {
        const h1 = document.querySelector('h1');
        const input = document.querySelector('#aeo-audit-url');
        const hero = h1?.closest('section');
        const rect = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        };
        const badges = [...document.querySelectorAll('section ul li')].slice(0, 3);
        return {
          theme: document.documentElement.getAttribute('data-theme'),
          h1: h1?.textContent?.trim(),
          h1Rect: rect(h1),
          inputRect: rect(input),
          heroRect: rect(hero),
          viewport: { w: window.innerWidth, h: window.innerHeight },
          scrollWidth: document.documentElement.scrollWidth,
          badges: badges.map((b) => b.textContent?.trim()),
          fontFamily: h1 ? getComputedStyle(h1).fontFamily : null,
        };
      });
      report.push({ route: c.route, vp: vp.name, theme, ...metrics });
      await context.close();
    }
  }
}

// Функциональная проверка: форма должна отправлять POST и переходить в
// scanning/result/error — любой из них доказывает, что логика жива.
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const apiRequests = [];
page.on('request', (req) => {
  if (req.url().includes('/api/ai-search/audit')) apiRequests.push(req.method());
});
await page.goto(`${BASE}/ai-search`, { waitUntil: 'networkidle' });
await page.fill('#aeo-audit-url', 'getmono.site');
await page.click('button[type=submit]');
await page.waitForTimeout(8000);
const auditState = await page.evaluate(() => {
  const body = document.body.innerText;
  return {
    scanning: body.includes('Проверяю сайт'),
    result: body.includes('Главные проблемы') || body.includes('Категории'),
    error: body.includes('Не получилось') || body.includes('Не смогли прочитать сайт'),
    text: body.slice(0, 400),
  };
});
await page.screenshot({ path: join(outDir, 'ru-audit-state.png') });
const finalReport = { report, apiRequests, auditState, consoleErrors };
writeFileSync(join(outDir, 'report.json'), JSON.stringify(finalReport, null, 2), 'utf8');
console.log(JSON.stringify(finalReport, null, 2));

await context.close();
await browser.close();
