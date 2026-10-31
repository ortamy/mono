const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const logs = [];
  const api = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type()+': '+m.text().slice(0,300)); });
  page.on('response', r => { const u = r.url(); if (u.includes('/api/widget/')) api.push(r.status()+' '+u); });
  await page.goto('https://getmono.site/concierge/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);
  const fixed = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('body *')).filter(el => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return cs.position === 'fixed' && r.width > 40 && r.width < 140 && r.height > 40 && r.height < 140 && r.top > 500 && r.left > 1000;
    }).map(el => { const r = el.getBoundingClientRect(); return { tag: el.tagName, txt: (el.textContent||'').trim().slice(0,40), x:r.x, y:r.y, w:r.width, h:r.height }; });
  });
  console.log('FIXED', JSON.stringify(fixed));
  if (fixed.length) {
    await page.mouse.click(fixed[0].x + fixed[0].w/2, fixed[0].y + fixed[0].h/2);
    await page.waitForTimeout(5000);
  }
  await page.screenshot({ path: '.arch-notes/audit-2026-10-29/ux-shots/prod-concierge-widget.png' });
  const text = await page.evaluate(() => document.body.innerText.slice(-3000));
  console.log('API', JSON.stringify(api));
  console.log('LOGS', JSON.stringify(logs.slice(0,20)));
  console.log('TAIL', text.replace(/\n+/g,' | ').slice(-1200));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
