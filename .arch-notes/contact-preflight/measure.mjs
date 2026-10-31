// Pre-flight measurement for /contact layout review (not product code).
// Measures current page height + key block positions at desktop/mobile.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:3100';
const PAGES = [
  ['/contact', 'ru'],
  ['/en/contact', 'en'],
];
const VIEWPORTS = [
  ['desktop-1440x900', { width: 1440, height: 900 }],
  ['laptop-1280x800', { width: 1280, height: 800 }],
  ['mobile-390x844', { width: 390, height: 844 }],
];

const browser = await chromium.launch();
const out = [];

for (const [path, lang] of PAGES) {
  for (const [label, viewport] of VIEWPORTS) {
    const page = await browser.newPage({ viewport });
    await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForTimeout(400);
    const data = await page.evaluate(() => {
      const rect = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top + window.scrollY), bottom: Math.round(r.bottom + window.scrollY), height: Math.round(r.height), width: Math.round(r.width) };
      };
      const cs = (sel, prop) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el)[prop] : null;
      };
      return {
        pageHeight: document.documentElement.scrollHeight,
        viewport: { w: window.innerWidth, h: window.innerHeight },
        header: rect('header'),
        main: rect('main#main-content'),
        h1: rect('h1'),
        h1Size: cs('h1', 'fontSize'),
        h1Line: cs('h1', 'lineHeight'),
        hero: rect('.page-hero'),
        heroPad: cs('.page-hero', 'padding'),
        heroH1: rect('.page-hero h1'),
        subtitle: rect('.page-hero .page-sub'),
        info: rect('.contact-info'),
        links: rect('.contact-links'),
        formBlock: rect('.contact-form-block'),
        bigTitle: rect('.contact-big-title'),
        form: rect('form'),
        footer: rect('footer'),
        footerTopAfterMain: null,
        bodyBg: getComputedStyle(document.body).backgroundColor,
      };
    });
    out.push({ path, lang, label, ...data });
    await page.close();
  }
}

await browser.close();
writeFileSync(new URL('./measurements.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
