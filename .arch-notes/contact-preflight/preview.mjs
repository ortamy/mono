// Pre-flight preview: proposed 2-column contact layout injected in the browser
// only (no repo changes). Produces screenshots + height measurements.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'http://127.0.0.1:3100';
const browser = await chromium.launch();
const results = [];

for (const path of ['/contact', '/en/contact']) {
  for (const [label, viewport] of [
    ['desktop-1440x900', { width: 1440, height: 900 }],
    ['lg-edge-1024x768', { width: 1024, height: 768 }],
    ['mobile-390x844', { width: 390, height: 844 }],
  ]) {
    const page = await browser.newPage({ viewport });
    await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 120000 });
    const data = await page.evaluate(
      ({ isDesktop }) => {
        let step = 'start';
        try {
          step = 'query';
          const hero = document.querySelector('.page-hero');
          const oldSection = hero.nextElementSibling;
          const info = document.querySelector('.contact-info');
          const formBlock = document.querySelector('.contact-form-block');
          const status = info.querySelector('.site-panel-status');
          const links = info.querySelector('.contact-links');
          const formEyebrow = formBlock.querySelector('.eyebrow');
          const title = formBlock.querySelector('.contact-big-title');
          const lead = formBlock.querySelector('.contact-big-sub');
          const eyebrow = hero.querySelector('.eyebrow');
          const h1 = hero.querySelector('h1');
          const sub = hero.querySelector('.page-sub');
          if (!hero || !info || !formBlock || !status || !links || !title || !lead || !h1 || !sub) {
            return { error: 'missing node', step };
          }

          step = 'build';
          const section = document.createElement('section');
          section.style.cssText = isDesktop
            ? 'max-width:1100px;margin:0 auto;padding:48px 32px 56px;'
            : 'max-width:1100px;margin:0 auto;padding:32px 20px 40px;';
          const grid = document.createElement('div');
          grid.style.cssText = isDesktop
            ? 'display:grid;grid-template-columns:1fr 1fr;column-gap:48px;row-gap:40px;align-items:start;'
            : 'display:grid;grid-template-columns:1fr;row-gap:40px;align-items:start;';
          const left = document.createElement('div');
          const right = document.createElement('div');
          left.style.minWidth = '0';
          right.style.minWidth = '0';

          step = 'left';
          h1.querySelector('br')?.replaceWith(document.createTextNode(' '));
          h1.removeAttribute('class');
          h1.style.cssText = 'margin:0;font-size:36px;line-height:1.1;letter-spacing:-1.4px;font-weight:600;';
          sub.removeAttribute('class');
          sub.style.cssText = 'margin:16px 0 0;max-width:420px;font-size:15px;line-height:1.55;color:var(--agentos-muted);';
          left.append(eyebrow, h1, sub);

          step = 'links';
          info.className = '';
          info.style.cssText = 'display:flex;flex-direction:column;gap:20px;align-items:flex-start;margin-top:28px;';
          links.className = '';
          links.style.cssText = 'display:flex;flex-direction:column;gap:10px;width:100%;font-size:14px;';
          links.querySelectorAll('a').forEach((a) => {
            a.style.cssText =
              'display:flex;height:44px;align-items:center;justify-content:space-between;gap:16px;padding:0 16px;border:1px solid var(--agentos-line);border-radius:6px;background:var(--agentos-card);font-size:14px;font-weight:500;';
          });
          status.className = '';
          status.style.cssText = 'display:flex;align-items:center;gap:8px;margin:0;font-size:12px;color:var(--agentos-muted);';
          left.append(info);

          step = 'right';
          formBlock.className = '';
          formEyebrow.style.cssText = 'margin:0;font-size:11px;';
          title.querySelector('br')?.replaceWith(document.createTextNode(' '));
          title.removeAttribute('class');
          title.style.cssText = 'margin:10px 0 0;font-size:24px;line-height:1.2;letter-spacing:-0.8px;font-weight:600;';
          lead.removeAttribute('class');
          lead.style.cssText = 'margin:8px 0 20px;max-width:380px;font-size:13px;line-height:1.55;color:var(--agentos-muted);';
          right.append(formBlock);

          step = 'swap';
          grid.append(left, right);
          section.append(grid);
          oldSection.remove();
          hero.replaceWith(section);

          step = 'measure';
          const box = (el) => {
            const b = el.getBoundingClientRect();
            return { top: Math.round(b.top + scrollY), bottom: Math.round(b.bottom + scrollY), height: Math.round(b.height) };
          };
          return {
            step,
            pageHeight: document.documentElement.scrollHeight,
            sectionTop: box(section).top,
            contentEnd: box(section).bottom,
            footerTop: box(document.querySelector('footer')).top,
            h1: box(h1),
            left: box(left),
            right: box(right),
            form: box(document.querySelector('form')),
          };
        } catch (error) {
          return { error: String(error), step };
        }
      },
      { isDesktop: viewport.width >= 1024 },
    );
    if (viewport.width === 1440 || viewport.width === 390) {
      const name = `proposed-${path.replace(/\W+/g, '_') || 'root'}-${label}.png`;
      await page.screenshot({ path: fileURLToPath(new URL(`./${name}`, import.meta.url)) });
    }
    results.push({ path, label, ...data });
    await page.close();
  }
}
await browser.close();
writeFileSync(new URL('./preview-measurements.json', import.meta.url), JSON.stringify(results, null, 2));
for (const r of results) {
  console.log(
    `${r.path} ${r.label} step=${r.step} err=${r.error ?? '-'} page=${r.pageHeight} contentEnd=${r.contentEnd} footerTop=${r.footerTop} h1=${r.h1?.height} form=${r.form?.height}`,
  );
}
