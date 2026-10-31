const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let docs = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest()) {
      docs += 1;
      console.log('NAV', docs, request.url());
    }
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('ERR', m.text().slice(0, 160));
  });
  page.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200)));
  await page.goto('http://localhost:3101/login/', { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(6000);
  console.log('URL', page.url());
  console.log('TITLE', await page.title());
  console.log('H1', await page.locator('h1').count());
  console.log('BODY', (await page.locator('body').innerText()).slice(0, 400));
  console.log('DOCS', docs);
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});

