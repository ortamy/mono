// Read-only production probe (GET only). Fonts/CSP/health.
import { chromium } from 'playwright';

const URL = process.argv[2] || 'https://getmono.site/';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
});
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + String(e).slice(0, 200)));
const resp = await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => {
  console.log('NAV ERROR', e.message);
  return null;
});
const csp = resp ? (resp.headers()['content-security-policy'] || '(none)') : '(no response)';
const data = await page.evaluate(() => {
  const body = getComputedStyle(document.body);
  const h1 = document.querySelector('h1');
  const h1s = h1 ? getComputedStyle(h1) : null;
  const sheetHrefs = [...document.styleSheets].map((s) => s.href || 'inline');
  const fontChecks = {};
  for (const f of ['Inter', 'Manrope', 'Geist', 'system-ui', 'Georgia']) {
    try { fontChecks[f] = document.fonts.check(`16px "${f}"`); } catch { fontChecks[f] = 'n/a'; }
  }
  return {
    title: document.title,
    bodyFont: body.fontFamily,
    h1Font: h1s ? h1s.fontFamily : null,
    loadedFonts: [...document.fonts].map((f) => `${f.family}:${f.status}`).slice(0, 20),
    sheetHrefs,
    fontChecks,
  };
});
console.log(JSON.stringify({ url: URL, status: resp ? resp.status() : null, csp, consoleErrors, data }, null, 2));
await browser.close();
