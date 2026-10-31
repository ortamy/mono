// Pre-flight prototype: simulate the proposed 2-column contact layout in the
// browser only (DOM/CSS injection, no repo changes) and measure the result.
// Purpose: prove the compressed layout fits better before writing code.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'http://127.0.0.1:3100';
const VIEWPORTS = [
  ['desktop-1440', { width: 1440, height: 900 }],
  ['laptop-1280', { width: 1280, height: 800 }],
  ['lg-edge-1024', { width: 1024, height: 768 }],
  ['tablet-768', { width: 768, height: 1024 }],
  ['mobile-390', { width: 390, height: 844 }],
];

const browser = await chromium.launch();
const results = [];

for (const path of ['/contact', '/en/contact']) {
  for (const [label, viewport] of VIEWPORTS) {
    for (const breakH1 of [true, false]) {
      const page = await browser.newPage({ viewport });
      await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 120000 });

      const data = await page.evaluate(
        ({ breakH1, isDesktop }) => {
          const hero = document.querySelector('.page-hero');
          const oldSection = hero.nextElementSibling;
          const info = document.querySelector('.contact-info');
          const formBlock = document.querySelector('.contact-form-block');

          // Build the proposed layout.
          const section = document.createElement('section');
          section.style.cssText = `max-width:1100px;margin:0 auto;padding:32px 32px 64px;`;

          const grid = document.createElement('div');
          grid.style.cssText = isDesktop
            ? 'display:grid;grid-template-columns:1fr 1fr;column-gap:48px;row-gap:40px;align-items:start;'
            : 'display:grid;grid-template-columns:1fr;row-gap:40px;align-items:start;';

          const left = document.createElement('div');
          const right = document.createElement('div');

          // LEFT: eyebrow + h1 + short subtitle
          const eyebrow = hero.querySelector('.eyebrow');
          const h1 = hero.querySelector('h1');
          if (!breakH1) h1.querySelector('br')?.remove();
          h1.removeAttribute('class');
          h1.style.cssText = 'margin:0;font-size:36px;line-height:1.1;letter-spacing:-1.4px;font-weight:600;';
          const sub = hero.querySelector('.page-sub');
          sub.removeAttribute('class');
          sub.style.cssText = 'margin:16px 0 0;max-width:420px;font-size:15px;line-height:1.55;color:var(--agentos-muted);';
          left.append(eyebrow, h1, sub);

          // LEFT: direct links stacked as full-width bordered rows
          info.style.cssText = 'display:flex;flex-direction:column;gap:28px;align-items:flex-start;margin-top:28px;';
          const links = info.querySelector('.contact-links');
          links.style.cssText = 'display:flex;flex-direction:column;gap:10px;width:100%;font-size:14px;';
          links.querySelectorAll('a').forEach((a) => {
            a.style.cssText =
              'display:flex;height:44px;align-items:center;justify-content:space-between;gap:16px;padding:0 16px;border:1px solid var(--agentos-line);border-radius:6px;background:var(--agentos-card);font-size:14px;font-weight:500;';
          });
          const status = info.querySelector('.site-panel-status');
          status.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:0;font-size:12px;color:var(--agentos-muted);';
          left.append(info);

          // RIGHT: eyebrow + h2-sized title + short lead + form
          const formEyebrow = formBlock.querySelector('.eyebrow');
          formEyebrow.style.margin = '0';
          formEyebrow.style.fontSize = '11px';
          const title = formBlock.querySelector('.contact-big-title');
          title.removeAttribute('class');
          title.style.cssText = 'margin:10px 0 0;font-size:24px;line-height:1.15;letter-spacing:-0.8px;font-weight:600;';
          const lead = formBlock.querySelector('.contact-big-sub');
          lead.removeAttribute('class');
          lead.style.cssText = 'margin:8px 0 20px;max-width:380px;font-size:13px;line-height:1.55;color:var(--agentos-muted);';
          right.append(formBlock);

          grid.append(left, right);
          section.append(grid);
          oldSection.remove();
          hero.replaceWith(section);

          const rect = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), height: Math.round(r.height), width: Math.round(r.width) };
          };
          return {
            pageHeight: document.documentElement.scrollHeight,
            contentEnd: Math.round(section.getBoundingClientRect().bottom + scrollY),
            footerTop: rect('footer')?.top,
            h1: rect('h1'),
            h1Size: getComputedStyle(document.querySelector('h1')).fontSize,
            form: rect('form'),
            formTitle: rect('h2, h3'),
            columns: getComputedStyle(grid).gridTemplateColumns,
          };
        },
        { breakH1, isDesktop: viewport.width >= 1024 },
      );

      const shotName = `${path.replace(/\W+/g, '_')}${label}-${breakH1 ? 'br' : 'nobr'}.png`;
      if (viewport.width === 1440 && breakH1) {
        await page.screenshot({ path: fileURLToPath(new URL(`./${shotName}`, import.meta.url)), fullPage: false });
      }
      results.push({ path, label, breakH1, ...data });
      await page.close();
    }
  }
}

await browser.close();
writeFileSync(new URL('./prototype-measurements.json', import.meta.url), JSON.stringify(results, null, 2));
for (const r of results) {
  console.log(
    `${r.path} ${r.label} h1br=${r.breakH1} page=${r.pageHeight} contentEnd=${r.contentEnd} footerTop=${r.footerTop} h1=${r.h1Size}/${r.h1?.height} form=${r.form?.height} cols=${r.columns}`,
  );
}
