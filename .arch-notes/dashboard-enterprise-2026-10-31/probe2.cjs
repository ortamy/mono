const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let fails = 0;
  page.on('requestfailed', (request) => {
    fails += 1;
    if (fails <= 25) console.log('FAILED', request.resourceType(), request.url().slice(0, 120), request.failure()?.errorText);
  });
  page.on('requestfinished', (request) => {
    if (request.isNavigationRequest()) console.log('NAV OK', request.url());
  });
  await page.goto('http://localhost:3100/login/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  console.log('DOC', await page.evaluate(() => document.readyState));
  console.log('SCRIPT COUNT', await page.evaluate(() => document.scripts.length));
  console.log('H1', await page.locator('h1').count());
  console.log('FAILS', fails);
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
