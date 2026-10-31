/* Untracked helper: is the reload loop dashboard-specific? */
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  for (const url of ['http://localhost:3101/', 'http://localhost:3101/dashboard/', 'http://localhost:3101/docs/']) {
    const page = await context.newPage();
    let navs = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navs += 1;
    });
    await page.goto(url, { waitUntil: 'commit', timeout: 180000 }).catch((e) => console.log('goto err', e.message.slice(0, 80)));
    await page.waitForTimeout(4000);
    console.log(url, '-> navigations in 4s:', navs);
    await page.close();
  }
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
