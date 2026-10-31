import { chromium } from 'playwright';
const OUT = '.arch-notes/audit-2026-10-29/ux-shots/';
const browser = await chromium.launch({ channel: 'chrome' });
const baseAcc = {
  id: 'audit-fresh', email: 'owner@barbershop21.ge', clinicName: 'Barbershop 21', domain: '',
  apiKey: 'sk_live_audit_000000000000000000000000', knowledge: '', plan: 'free',
  createdAt: '2026-10-29T08:00:00.000Z', onboarding: { clinicName: false, knowledge: false, snippet: false },
  widgetEnabled: true,
  widget: { primaryColor: '#0d9488', bgColor: '#0a0a0a', textColor: '#ffffff', avatarUrl: '', welcomeMessage: 'Здравствуйте!', quickReplies: [], lang: 'ru' },
  webhookUrl: '', icsUrl: '',
};
async function pageInit(acc, usage) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ru-RU' });
  await ctx.addInitScript(({ acc }) => {
    localStorage.setItem('mono.auth.token.v1', 'audit-token');
    localStorage.setItem('mono.auth.mode.v1', 'server');
    localStorage.setItem('mono.auth.account.v1', JSON.stringify(acc));
  }, { acc });
  const page = await ctx.newPage();
  await page.route('**/api/account/me*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, account: acc, usage }) }));
  return { ctx, page };
}
// 1) onboarding step1 mobile fresh
{
  const { ctx, page } = await pageInit(baseAcc, { used: 0, limit: 200, remaining: 200, exhausted: false, plan: 'free' });
  await page.goto('http://localhost:3100/dashboard/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: OUT + 'onboarding-step1-mobile-fresh.png' });
  console.log('step1 mobile:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120));
  await ctx.close();
}
// 2) crypto modal ready mobile
{
  const done = { ...baseAcc, onboarding: { clinicName: true, knowledge: true, snippet: true } };
  const { ctx, page } = await pageInit(done, { used: 200, limit: 200, remaining: 0, exhausted: true, plan: 'free' });
  await page.route('**/api/payments/blockbee/create*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      address: 'TXk9aBcDeFgHiJkLmNoPqRsTuVwXyZ12345', asset: 'USDT', network: 'TRC20 (Tron)', amountUsd: 49,
      qr: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><rect x="20" y="20" width="60" height="60" fill="#000"/><rect x="120" y="20" width="60" height="60" fill="#000"/><rect x="20" y="120" width="60" height="60" fill="#000"/><rect x="120" y="120" width="30" height="30" fill="#000"/></svg>').toString('base64'),
      expiresAt: new Date(Date.now() + 30 * 60000).toISOString(), minimumCoin: 49,
    }),
  }));
  await page.goto('http://localhost:3100/dashboard/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  // card below fold: включаем модалку кнопкой
  const btn = page.getByRole('button', { name: /Оплатить криптой/ });
  await btn.first().click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT + 'crypto-checkout-ready-mobile-2.png' });
  const g = await page.evaluate(() => { const d = document.querySelector('[role=dialog]'); const r = d && d.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y), bottom: Math.round(r.bottom), vh: innerHeight } : null; });
  console.log('crypto mobile ready:', JSON.stringify(g));
  await ctx.close();
}
// 3) concierge mobile viewport top + pricing section
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ru-RU' });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3100/concierge/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'concierge-mobile-viewport.png' });
  await page.locator('#pricing').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + 'concierge-mobile-pricing.png' });
  await ctx.close();
}
await browser.close();
