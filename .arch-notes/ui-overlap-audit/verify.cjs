/* Untracked verification: blog article, /robots, dashboard mobile + themes. */
const { chromium } = require('playwright');
const path = require('path');

const BASE = 'http://localhost:3101';
const OUT = __dirname;

function flags() {
  const rows = [];
  for (const node of document.querySelectorAll('h1,h2,h3,h4')) {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height || style.display === 'none' || style.visibility === 'hidden') continue;
    const fontSize = parseFloat(style.fontSize);
    const lineHeight = style.lineHeight === 'normal' ? fontSize * 1.2 : parseFloat(style.lineHeight);
    const letterSpacing = style.letterSpacing === 'normal' ? 0 : parseFloat(style.letterSpacing);
    rows.push({
      tag: node.tagName,
      text: (node.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 45),
      fontSize: +fontSize.toFixed(2),
      lineHeight: +lineHeight.toFixed(2),
      letterSpacing,
      bad: fontSize <= 20 && (Math.abs(letterSpacing / fontSize) > 0.08 || lineHeight / fontSize < 1.05),
    });
  }
  return { rows, overflowX: document.documentElement.scrollWidth - window.innerWidth };
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

  // /robots has a meta-refresh to /admin/agents (intentional), so it cannot be
  // measured in-place. Its h1 has explicit tracking and inherits the safe
  // base leading from globals.css.

  // Blog article: take the first real link from the index.
  await page.goto(`${BASE}/blog`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('a[href*="/blog/"]', { timeout: 60000 });
  const hrefs = await page.locator('a[href*="/blog/"]').evaluateAll((nodes) =>
    [...new Set(nodes.map((n) => n.getAttribute('href')).filter((h) => h && h !== '/blog/' && h !== '/en/blog/'))],
  );
  console.log('blog links sample:', hrefs.slice(0, 3));
  const articleHref = hrefs[0];
  if (articleHref) {
    const response = await page.goto(`${BASE}${articleHref}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForTimeout(400);
    const article = await page.evaluate(flags);
    console.log(
      `blog article ${articleHref} -> ${response ? response.status() : '?'} headings=${article.rows.length} bad=${article.rows.filter((r) => r.bad).length}`,
    );
    for (const row of article.rows.filter((r) => r.bad)) console.log('  !!', JSON.stringify(row));
  }

  // Dashboard: demo login + enterprise plan.
  const login = await context.request.post(`${BASE}/api/account/login`, {
    data: { email: 'demo@clinic.ge', password: 'demo-pass-123' },
  });
  const auth = await login.json();
  await context.addInitScript(
    ({ token, account }) => {
      localStorage.setItem('mono.auth.token.v1', token);
      localStorage.setItem('mono.auth.account.v1', JSON.stringify(account));
      localStorage.setItem('mono.auth.mode.v1', 'server');
      localStorage.setItem('mono.dashboard.sim-plan.v1', 'enterprise');
    },
    { token: auth.token, account: auth.account },
  );

  await page.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('h1', { timeout: 60000 });
  await page.waitForTimeout(900);
  const agentsTab = page.locator('aside [role="tab"]', { hasText: 'Агенты' }).first();
  await agentsTab.click();
  await page.waitForTimeout(500);

  const desktop = await page.evaluate(flags);
  console.log(`dashboard/agents desktop headings=${desktop.rows.length} overflowX=${desktop.overflowX} bad=${desktop.rows.filter((r) => r.bad).length}`);
  const titles = await page.locator('#panel-agents h2').evaluateAll((nodes) =>
    nodes.map((n) => {
      const s = getComputedStyle(n);
      return { text: n.textContent.trim(), fontSize: s.fontSize, lineHeight: s.lineHeight, letterSpacing: s.letterSpacing };
    }),
  );
  console.log('agent titles:', JSON.stringify(titles));
  await page.screenshot({ path: path.join(OUT, 'final-agents-light.png') });
  await page.locator('button[data-theme-current]').first().click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, 'final-agents-dark.png') });
  console.log('theme after toggle:', await page.locator('html').getAttribute('data-theme'));

  // Mobile
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(`${BASE}/dashboard/`, { waitUntil: 'load', timeout: 120000 });
  await mobile.waitForSelector('h1', { timeout: 120000 });
  await mobile.waitForTimeout(900);
  const mobileAgentsTab = mobile.locator('nav button[aria-pressed]', { hasText: 'Агенты' }).first();
  if (await mobileAgentsTab.count()) {
    await mobileAgentsTab.click();
    await mobile.waitForTimeout(500);
  }
  const mobileFlags = await mobile.evaluate(flags);
  console.log(`dashboard/agents mobile headings=${mobileFlags.rows.length} overflowX=${mobileFlags.overflowX} bad=${mobileFlags.rows.filter((r) => r.bad).length}`);
  await mobile.screenshot({ path: path.join(OUT, 'final-agents-mobile.png') });

  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
