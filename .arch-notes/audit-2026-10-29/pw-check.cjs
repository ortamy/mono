const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto('https://example.com', { timeout: 30000 });
  console.log('OK', await page.title());
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
