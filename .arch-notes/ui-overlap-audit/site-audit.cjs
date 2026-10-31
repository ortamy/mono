/* Untracked audit: scans headings on key routes for collapsed typography. */
const { chromium } = require('playwright');

const BASE = 'http://localhost:3101';
const ROUTES = [
  '/',
  '/en',
  '/pricing',
  '/en/pricing',
  '/contact',
  '/en/contact',
  '/terms',
  '/en/terms',
  '/privacy',
  '/not-found',
  '/web',
  '/en/web',
  '/agents',
  '/blog',
  '/blog/14-day-ai-integration-roadmap',
  '/docs',
  '/solutions',
  '/enterprise',
  '/voice',
  '/concierge',
  '/audit',
  '/design',
  '/stack',
  '/robots',
];

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const problems = [];

  for (const route of ROUTES) {
    let status = 0;
    try {
      const response = await page.goto(`${BASE}${route}`, { waitUntil: 'load', timeout: 120000 });
      status = response ? response.status() : 0;
      await page.waitForTimeout(350);
    } catch (error) {
      problems.push({ route, status: 'NAV ERROR', detail: String(error).slice(0, 120) });
      continue;
    }

    const result = await page.evaluate(() => {
      const rows = [];
      const nodes = document.querySelectorAll('h1,h2,h3,h4');
      for (const node of nodes) {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (style.visibility === 'hidden' || style.display === 'none') continue;
        const fontSize = parseFloat(style.fontSize);
        const lineHeight = style.lineHeight === 'normal' ? fontSize * 1.2 : parseFloat(style.lineHeight);
        const letterSpacing = style.letterSpacing === 'normal' ? 0 : parseFloat(style.letterSpacing);
        rows.push({
          tag: node.tagName,
          text: (node.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50),
          fontSize,
          lineHeight,
          letterSpacing,
          trackingRatio: letterSpacing / fontSize,
          leadingRatio: lineHeight / fontSize,
        });
      }
      return {
        rows,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        docTitle: document.title.slice(0, 60),
      };
    });

    const bad = result.rows.filter(
      (row) =>
        (row.fontSize <= 20 && Math.abs(row.trackingRatio) > 0.08) ||
        (row.fontSize <= 20 && row.leadingRatio < 1.05),
    );

    console.log(
      `${route.padEnd(38)} ${String(status).padEnd(4)} headings=${String(result.rows.length).padEnd(3)} overflowX=${result.overflowX} collapsed=${bad.length}`,
    );
    for (const row of bad) {
      console.log(
        `  !! ${row.tag} ${row.fontSize}px lh=${row.lineHeight.toFixed(1)} ls=${row.letterSpacing}px (${(row.trackingRatio * 100).toFixed(1)}% em) "${row.text}"`,
      );
      problems.push({ route, ...row });
    }
    if (result.overflowX > 1) {
      console.log(`  !! horizontal overflow ${result.overflowX}px on ${route}`);
      problems.push({ route, overflowX: result.overflowX });
    }
  }

  console.log(`\nTOTAL PROBLEMS: ${problems.length}`);
  await browser.close();
})().catch((error) => {
  console.error('FAILED', error);
  process.exit(1);
});
