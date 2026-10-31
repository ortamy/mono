/* Прод-проверки (GET), демо-кабинет и форма аудита. Только наблюдение. */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), '.arch-notes', 'audit-2026-10-29', 'ux-shots');
fs.mkdirSync(OUT, { recursive: true });
const R = { prod: {}, demo: {}, auditForm: {}, shots: [] };
const browser = await chromium.launch({ channel: 'chrome' });

async function ctxPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, locale: 'ru-RU' });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const net = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 240)));
  page.on('response', async (r) => {
    const u = r.url();
    if (/api\/widget\/(config|chat)/.test(u) || /api\/account/.test(u) || /api\/payments/.test(u)) {
      let body = '';
      try { body = (await r.text()).slice(0, 300); } catch {}
      net.push({ status: r.status(), url: u.slice(0, 140), body });
    }
  });
  return { ctx, page, consoleErrors, net };
}

async function snap(page, name) {
  const f = path.join(OUT, name + '.png');
  await page.screenshot({ path: f });
  R.shots.push(path.relative(process.cwd(), f));
}

try {
  /* ------------------------------- PROD ------------------------------- */
  for (const [url, tag, label] of [
    ['https://getmono.site/concierge/', 'prod-concierge', 'Открыть чат'],
    ['https://getmono.site/en/concierge/', 'prod-en-concierge', 'Open chat'],
  ]) {
    const { ctx, page, consoleErrors, net } = await ctxPage();
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => { consoleErrors.push('goto ' + e.message); return null; });
    await page.waitForTimeout(2500);
    R.prod[tag] = { status: resp && resp.status(), url: page.url(), title: await page.title(), consoleErrors: consoleErrors.slice(0, 5) };
    await snap(page, tag + '-top');
    const launcher = page.locator('[data-mono-widget] .launcher');
    const placeholder = page.locator('[data-mono-launcher]');
    R.prod[tag].launcherCount = (await launcher.count()) + (await placeholder.count());
    if ((await launcher.count()) || (await placeholder.count())) {
      if (await launcher.count()) await launcher.first().click({ force: true }).catch((e) => consoleErrors.push('click ' + e.message));
      else await placeholder.first().click({ force: true }).catch((e) => consoleErrors.push('click ' + e.message));
      await page.waitForTimeout(2000);
      await snap(page, tag + '-widget-open');
      const panel = await page.evaluate(() => {
        const host = document.querySelector('[data-mono-widget]');
        const sr = host && host.shadowRoot;
        if (!sr) return null;
        const p = sr.querySelector('.panel');
        return {
          panelHidden: p ? p.hidden : null,
          text: sr.textContent.replace(/\s+/g, ' ').trim().slice(0, 500),
          input: !!sr.querySelector('.input'),
        };
      });
      R.prod[tag].panel = panel;
      R.prod[tag].network = net;
      // config request failure visible in console?
      R.prod[tag].consoleAfterOpen = consoleErrors.slice(0, 10);
    }
    await ctx.close();
  }

  // prod pricing + dashboard CTA behavior
  {
    const { ctx, page, consoleErrors } = await ctxPage();
    await page.goto('https://getmono.site/pricing/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await snap(page, 'prod-pricing');
    R.prod.pricing = {
      status: (await page.request.get('https://getmono.site/pricing/')).status(),
      links: await page.evaluate(() => Array.from(document.querySelectorAll('main a')).map((a) => ({ text: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: a.getAttribute('href') }))),
      consoleErrors: consoleErrors.slice(0, 3),
    };
    await ctx.close();
  }

  // prod demo restaurant (demo keys, no domain)
  {
    const { ctx, page, consoleErrors, net } = await ctxPage();
    await page.goto('https://getmono.site/demo/restaurant/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(2000);
    const launcher = page.locator('[data-mono-widget] .launcher');
    const placeholder2 = page.locator('[data-mono-launcher]');
    R.prod.demoRestaurant = { launcherCount: (await launcher.count()) + (await placeholder2.count()), consoleErrors: consoleErrors.slice(0, 5) };
    if (await launcher.count()) {
      await launcher.first().click({ force: true }).catch(() => {});
      await page.waitForTimeout(1500);
      await snap(page, 'prod-demo-restaurant-widget');
      R.prod.demoRestaurant.text = await page.evaluate(() => {
        const host = document.querySelector('[data-mono-widget]');
        const sr = host && host.shadowRoot;
        return sr ? sr.textContent.replace(/\s+/g, ' ').trim().slice(0, 400) : null;
      });
      R.prod.demoRestaurant.network = net;
    }
    await ctx.close();
  }

  /* --------------------- LOCAL: demo login → tabs --------------------- */
  {
    const { ctx, page, consoleErrors } = await ctxPage();
    await page.goto('http://localhost:3100/login/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const demoBtn = page.getByRole('button', { name: /Открыть демо/ });
    R.demo.loginButton = await demoBtn.count();
    if (await demoBtn.count()) {
      await demoBtn.first().click();
      await page.waitForTimeout(3500);
    }
    R.demo.url = page.url();
    await snap(page, 'demo-login-dashboard');
    // открыть «Диалоги»
    const dialogs = page.locator('#tab-dialogs');
    if (await dialogs.count()) {
      await dialogs.first().click();
      await page.waitForTimeout(1200);
      await snap(page, 'demo-dashboard-dialogs');
      R.demo.dialogsText = (await page.locator('#panel-dialogs').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 800);
    }
    const leads = page.locator('#tab-leads');
    if (await leads.count()) {
      await leads.first().click();
      await page.waitForTimeout(1200);
      await snap(page, 'demo-dashboard-leads');
      R.demo.leadsText = (await page.locator('#panel-leads').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 800);
    }
    // мобильная версия диалогов
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await snap(page, 'demo-dashboard-mobile');
    R.demo.consoleErrors = consoleErrors.slice(0, 5);
    await ctx.close();
  }

  /* ------------------- LOCAL: site audit form (mock) ------------------- */
  {
    const { ctx, page } = await ctxPage();
    await page.goto('http://localhost:3100/concierge/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const section = page.locator('#audit');
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await snap(page, 'concierge-audit-form');
    const inputs = await section.evaluate((el) => Array.from(el.querySelectorAll('input,textarea,select,button')).map((i) => ({
      tag: i.tagName.toLowerCase(), type: i.getAttribute('type'), name: i.getAttribute('name'), label: i.getAttribute('aria-label'), placeholder: i.getAttribute('placeholder'), text: (i.textContent || '').trim().slice(0, 40),
    })));
    R.auditForm.inputs = inputs;
    const urlInput = section.locator('input').first();
    if (await urlInput.count()) {
      await urlInput.fill('barbershop21.ge');
      const submit = section.getByRole('button').last();
      await submit.click().catch(() => {});
      await page.waitForTimeout(1200);
      await snap(page, 'concierge-audit-result');
      R.auditForm.afterText = (await section.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 700);
      R.auditForm.hasEmailField = await section.locator('input[type=email]').count();
      R.auditForm.hasPhoneField = await section.locator('input[type=tel]').count();
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

fs.writeFileSync(path.join(OUT, '..', 'ux-prod-checks.json'), JSON.stringify(R, null, 2));
console.log(JSON.stringify({ shots: R.shots.length, prod: Object.keys(R.prod), demo: R.demo.url, audit: R.auditForm.inputs?.length }, null, 2));
console.log(R.shots.join('\n'));
