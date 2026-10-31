const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const api = [];
  page.on('response', r => { const u = r.url(); if (u.includes('/api/widget/')) api.push(r.status()+' '+u); });
  await page.goto('https://getmono.site/concierge/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);
  const host = page.locator('[data-mono-widget]');
  console.log('HOSTS', await host.count());
  if (await host.count()) {
    await page.screenshot({ path: '.arch-notes/audit-2026-10-29/ux-shots/prod-widget-launcher.png' });
    const launcher = host.locator('.launcher');
    console.log('LAUNCHER', await launcher.count(), await launcher.isVisible().catch(()=>false));
    await launcher.click({ force: true }).catch(e => console.log('CLICKERR', e.message));
    await page.waitForTimeout(3000);
    await page.screenshot({ path: '.arch-notes/audit-2026-10-29/ux-shots/prod-widget-open.png' });
    const panelText = await host.locator('.panel').innerText().catch(()=> '');
    console.log('PANEL', panelText.replace(/\n+/g,' | ').slice(0,800));
  }
  console.log('API', JSON.stringify(api));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
