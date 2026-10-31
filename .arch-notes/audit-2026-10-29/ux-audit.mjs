/* UX-аудит mono. (2026-10-29): скриншоты + замеры. Только чтение/наблюдение.
 * Запуск: node .arch-notes/audit-2026-10-29/ux-audit.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:3100';
const OUT = path.join(process.cwd(), '.arch-notes', 'audit-2026-10-29', 'ux-shots');
fs.mkdirSync(OUT, { recursive: true });

const report = { shots: [], findings: {}, pages: {} };

function shotName(n) { return path.join(OUT, n + '.png'); }

async function measure(page, key) {
  const data = await page.evaluate(() => {
    const vw = window.innerWidth;
    const de = document.documentElement;
    const overflowX = de.scrollWidth > de.clientWidth + 1;
    const offenders = [];
    const taps = [];
    const tiny = [];
    const noAlt = [];
    let fixed = [];
    const all = document.querySelectorAll('*');
    for (const el of all) {
      if (!(el instanceof HTMLElement)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 1 && r.width > 24) {
        offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 70), right: Math.round(r.right), w: Math.round(r.width), text: (el.textContent || '').trim().slice(0, 40) });
      }
      const isInteractive = el.matches('button,a[href],input,select,textarea,[role="button"],[role="radio"],[role="tab"]');
      if (isInteractive && (r.width < 44 || r.height < 44)) {
        taps.push({ tag: el.tagName.toLowerCase(), w: Math.round(r.width), h: Math.round(r.height), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40) });
      }
      if (el.childElementCount === 0 && (el.textContent || '').trim()) {
        const fs = parseFloat(cs.fontSize);
        if (fs && fs < 12) tiny.push({ fs, text: el.textContent.trim().slice(0, 40) });
      }
      if (el.tagName === 'IMG' && !el.hasAttribute('alt')) noAlt.push(el.getAttribute('src') || '');
      if (cs.position === 'fixed') fixed.push({ tag: el.tagName.toLowerCase(), z: cs.zIndex, cls: String(el.className).slice(0, 50) });
    }
    return {
      vw, sw: de.scrollWidth, overflowX,
      offenders: offenders.slice(0, 8),
      taps: taps.slice(0, 10),
      tiny: tiny.slice(0, 6),
      noAlt: noAlt.slice(0, 5),
      h1: Array.from(document.querySelectorAll('h1')).map((h) => h.textContent.trim().slice(0, 90)),
    };
  });
  report.pages[key] = data;
}

async function openPage(browser, url, opts = {}) {
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: opts.reducedMotion || 'no-preference',
    isMobile: !!opts.isMobile,
    hasTouch: !!opts.isMobile,
    locale: 'ru-RU',
  });
  const page = await ctx.newPage();
  if (opts.mock) await opts.mock(ctx, page);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 45000 }).catch((e) => errors.push('goto: ' + e.message));
  await page.waitForTimeout(opts.wait ?? 900);
  return { ctx, page, errors };
}

async function snap(page, name, opts = {}) {
  const file = shotName(name);
  await page.screenshot({ path: file, fullPage: opts.fullPage ?? false });
  report.shots.push(path.relative(process.cwd(), file));
}

const account = {
  id: 'audit-acct-1',
  email: 'owner@barbershop21.ge',
  clinicName: 'Barbershop 21',
  domain: '',
  apiKey: 'sk_live_audit_000000000000000000000000',
  knowledge: '',
  plan: 'free',
  createdAt: '2026-10-29T08:00:00.000Z',
  onboarding: { clinicName: false, knowledge: false, snippet: false },
  widgetEnabled: true,
  widget: {
    primaryColor: '#0d9488', bgColor: '#0a0a0a', textColor: '#ffffff', avatarUrl: '',
    welcomeMessage: 'Здравствуйте! Я AI-консьерж компании «Barbershop 21». Чем могу помочь?',
    quickReplies: ['Сколько стоит стрижка?', 'Когда можно записаться?', 'Где вы находитесь?'],
    lang: 'ru',
  },
  webhookUrl: '', icsUrl: '',
};

function usage(used = 0, exhausted = false, plan = 'free') {
  return { used, limit: 200, remaining: Math.max(200 - used, 0), exhausted, plan };
}

async function seedAuth(ctx, acc, plan = 'free', used = 0, exhausted = false) {
  await ctx.addInitScript(({ acc, used, exhausted, plan }) => {
    localStorage.setItem('mono.auth.token.v1', 'audit-token');
    localStorage.setItem('mono.auth.mode.v1', 'server');
    localStorage.setItem('mono.auth.account.v1', JSON.stringify(acc));
    window.__auditUsed = used;
    window.__auditExhausted = exhausted;
    window.__auditPlan = plan;
  }, { acc, used, exhausted, plan });
}

async function mockAccountApi(page, getState) {
  await page.route('**/api/account/me*', async (route) => {
    if (route.request().method() === 'PATCH') {
      const patch = JSON.parse(route.request().postData() || '{}');
      const next = getState();
      if (patch.clinicName !== undefined) { next.account.clinicName = patch.clinicName; next.account.onboarding.clinicName = true; }
      if (patch.knowledge !== undefined) { next.account.knowledge = patch.knowledge; next.account.onboarding.knowledge = true; }
      if (patch.onboarding) next.account.onboarding = { ...next.account.onboarding, ...patch.onboarding };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, account: next.account, usage: next.usage }) });
      return;
    }
    const s = getState();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, account: s.account, usage: s.usage }) });
  });
}

/* ------------------------------- public pages ------------------------------ */
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined });
try {
  // HOME
  for (const [vw, vh, tag, mobile] of [[1440, 900, 'desktop', false], [390, 844, 'mobile', true], [768, 1024, 'tablet', false]]) {
    const { ctx, page, errors } = await openPage(browser, '/', { viewport: { width: vw, height: vh }, isMobile: mobile });
    await snap(page, `home-${tag}${tag === 'desktop' ? '' : '-full'}`, { fullPage: tag !== 'desktop' });
    await measure(page, `home-${tag}`);
    if (errors.length) report.findings[`console-home-${tag}`] = errors.slice(0, 4);
    await ctx.close();
  }

  // CONCIERGE
  for (const [vw, vh, tag, mobile] of [[1440, 1000, 'desktop', false], [390, 844, 'mobile', true], [768, 1024, 'tablet', false]]) {
    const { ctx, page, errors } = await openPage(browser, '/concierge', { viewport: { width: vw, height: vh }, isMobile: mobile, wait: 1400 });
    await snap(page, `concierge-${tag}`, { fullPage: true });
    await measure(page, `concierge-${tag}`);
    if (errors.length) report.findings[`console-concierge-${tag}`] = errors.slice(0, 4);
    await ctx.close();
  }

  // CONCIERGE CTA map + actual "Открыть демо" destination
  {
    const { ctx, page } = await openPage(browser, '/concierge', { viewport: { width: 1440, height: 900 }, wait: 1200 });
    const links = await page.evaluate(() => Array.from(document.querySelectorAll('main a')).map((a) => ({
      text: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50),
      href: a.getAttribute('href'),
    })));
    report.findings['concierge-links'] = links;
    const demo = page.getByRole('link', { name: /Открыть демо/ }).first();
    if (await demo.count()) {
      await demo.click();
      await page.waitForTimeout(1200);
      report.findings['concierge-open-demo-url'] = page.url();
      await snap(page, 'concierge-open-demo-destination');
    }
    await ctx.close();
  }

  // CONCIERGE widget opened
  {
    const { ctx, page } = await openPage(browser, '/concierge', { viewport: { width: 1440, height: 900 }, wait: 2500 });
    const launcher = page.locator('[data-mono-widget] .launcher');
    if (await launcher.count()) {
      await launcher.first().click({ force: true }).catch(() => {});
      await page.waitForTimeout(900);
      await snap(page, 'concierge-widget-open-desktop');
      const a11y = await page.evaluate(() => {
        const host = document.querySelector('[data-mono-widget]');
        const sr = host && host.shadowRoot;
        if (!sr) return null;
        const panel = sr.querySelector('.panel');
        const input = sr.querySelector('.input');
        return {
          panelAriaModal: panel && panel.getAttribute('aria-modal'),
          activeInShadow: sr.activeElement ? sr.activeElement.className : null,
          focusInPanel: input ? sr.activeElement === input : null,
          bodyOverflow: getComputedStyle(document.body).overflow,
          panelRect: panel && panel.getBoundingClientRect().toJSON(),
          inputRect: input && input.getBoundingClientRect().toJSON(),
          launcherRect: sr.querySelector('.launcher') && sr.querySelector('.launcher').getBoundingClientRect().toJSON(),
        };
      });
      report.findings['widget-desktop'] = a11y;
      // Esc закрывает
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      const closed = await page.evaluate(() => {
        const host = document.querySelector('[data-mono-widget]');
        const sr = host && host.shadowRoot;
        const panel = sr && sr.querySelector('.panel');
        return panel ? panel.hidden : null;
      });
      report.findings['widget-esc-closes'] = closed;
    } else {
      report.findings['widget-desktop'] = 'launcher not found';
    }
    await ctx.close();
  }

  // CONCIERGE widget mobile
  {
    const { ctx, page } = await openPage(browser, '/concierge', { viewport: { width: 390, height: 844 }, isMobile: true, wait: 2500 });
    const launcher = page.locator('[data-mono-widget] .launcher');
    if (await launcher.count()) {
      await launcher.first().click({ force: true }).catch(() => {});
      await page.waitForTimeout(900);
      await snap(page, 'concierge-widget-open-mobile');
      const geo = await page.evaluate(() => {
        const host = document.querySelector('[data-mono-widget]');
        const sr = host && host.shadowRoot;
        const panel = sr && sr.querySelector('.panel');
        const r = panel && panel.getBoundingClientRect();
        return {
          panel: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } : null,
          vh: window.innerHeight, vw: window.innerWidth,
          inputH: sr && sr.querySelector('.input') ? Math.round(sr.querySelector('.input').getBoundingClientRect().height) : null,
          inputFs: sr && sr.querySelector('.input') ? getComputedStyle(sr.querySelector('.input')).fontSize : null,
          bodyOverflow: getComputedStyle(document.body).overflow,
        };
      });
      report.findings['widget-mobile'] = geo;
    }
    await ctx.close();
  }

  // PRICING
  for (const [vw, vh, tag, mobile] of [[1440, 900, 'desktop', false], [390, 844, 'mobile', true]]) {
    const { ctx, page, errors } = await openPage(browser, '/pricing', { viewport: { width: vw, height: vh }, isMobile: mobile });
    await snap(page, `pricing-${tag}`, { fullPage: true });
    await measure(page, `pricing-${tag}`);
    const links = await page.evaluate(() => Array.from(document.querySelectorAll('main a')).map((a) => ({ text: (a.textContent || '').trim().slice(0, 40), href: a.getAttribute('href') })));
    report.findings[`pricing-links-${tag}`] = links;
    if (errors.length) report.findings[`console-pricing-${tag}`] = errors.slice(0, 3);
    await ctx.close();
  }

  // AUTH
  for (const url of ['/register', '/login']) {
    for (const [vw, vh, tag, mobile] of [[1440, 900, 'desktop', false], [390, 844, 'mobile', true]]) {
      const { ctx, page, errors } = await openPage(browser, url, { viewport: { width: vw, height: vh }, isMobile: mobile });
      await snap(page, `${url.slice(1)}-${tag}`, { fullPage: !mobile });
      await measure(page, `${url.slice(1)}-${tag}`);
      if (errors.length) report.findings[`console-${url}-${tag}`] = errors.slice(0, 3);
      await ctx.close();
    }
  }

  // AUTH validation: empty submit + short password (client validation expected)
  {
    const { ctx, page } = await openPage(browser, '/register', { viewport: { width: 1440, height: 900 } });
    await page.locator('button[type=submit]').click();
    await page.waitForTimeout(600);
    await snap(page, 'register-empty-submit');
    const state = await page.evaluate(() => ({
      alerts: Array.from(document.querySelectorAll('[role=alert]')).map((e) => e.textContent.trim()),
      invalid: Array.from(document.querySelectorAll(':invalid')).map((e) => e.getAttribute('name') || e.tagName),
    }));
    report.findings['register-empty-submit'] = state;
    await ctx.close();
  }

  // LOGIN → click "Открыть демо" would write; instead check /dashboard unauth redirect
  {
    const { ctx, page, errors } = await openPage(browser, '/dashboard', { viewport: { width: 1440, height: 900 }, wait: 1800 });
    await page.waitForTimeout(1200);
    report.findings['dashboard-unauth-url'] = page.url();
    await snap(page, 'dashboard-unauth-redirect');
    if (errors.length) report.findings['console-dashboard-unauth'] = errors.slice(0, 5);
    await ctx.close();
  }

  // DEMO index + restaurant
  for (const [url, tag, vw, vh, mobile] of [['/demo', 'desktop', 1440, 900, false], ['/demo', 'mobile', 390, 844, true], ['/demo/restaurant', 'desktop', 1440, 900, false], ['/demo/restaurant', 'mobile', 390, 844, true], ['/demo/dental-house', 'mobile', 390, 844, true]]) {
    const { ctx, page, errors } = await openPage(browser, url, { viewport: { width: vw, height: vh }, isMobile: mobile, wait: 1800 });
    await snap(page, `demo-${url.split('/').filter(Boolean).pop()}-${tag}`, { fullPage: mobile });
    await measure(page, `demo-${url}-${tag}`);
    if (errors.length) report.findings[`console-${url}-${tag}`] = errors.slice(0, 3);
    await ctx.close();
  }

  // 404
  {
    const { ctx, page } = await openPage(browser, '/this-page-does-not-exist-audit', { viewport: { width: 1440, height: 900 } });
    await snap(page, '404');
    report.findings['404-title'] = await page.title();
    await ctx.close();
  }

  /* ------------------------------ dashboard ------------------------------ */
  // Onboarding: authenticated fresh account
  {
    const state = { account: { ...account }, usage: usage(0) };
    const { ctx, page, errors } = await openPage(browser, '/dashboard', {
      viewport: { width: 1440, height: 900 },
      mock: async (context, p) => { await seedAuth(context, state.account); await mockAccountApi(p, () => state); },
      wait: 2200,
    });
    await snap(page, 'onboarding-step1-desktop');
    await measure(page, 'onboarding-step1-desktop');
    // Step 1 validation: очистить имя и нажать «Продолжить» — ждём текст ошибки
    await page.locator('#onboarding-clinic').fill('');
    await page.getByRole('button', { name: /Продолжить|Continue/ }).click().catch(() => {});
    await page.waitForTimeout(500);
    const step1err = await page.evaluate(() => Array.from(document.querySelectorAll('[role=alert]')).map((e) => e.textContent.trim()));
    report.findings['onboarding-empty-name'] = step1err;
    await snap(page, 'onboarding-empty-name-error');
    // fill name via PATCH mock
    await page.locator('#onboarding-clinic').fill('Barbershop 21');
    await page.getByRole('button', { name: /Продолжить|Continue/ }).click();
    await page.waitForTimeout(700);
    await snap(page, 'onboarding-step2-desktop');
    const step2fields = await page.evaluate(() => ({
      textareaHasVisibleLabel: !!document.querySelector('label:not(.sr-only)[for=onboarding-knowledge]'),
      placeholder: document.querySelector('#onboarding-knowledge')?.getAttribute('placeholder'),
      continueDisabledNoText: (() => { const b = Array.from(document.querySelectorAll('button')).find((x) => /Продолжить/.test(x.textContent || '')); return b ? { disabled: b.disabled, ariaDisabled: b.getAttribute('aria-disabled') } : null; })(),
    }));
    report.findings['onboarding-step2'] = step2fields;
    // continue with empty knowledge → error?
    await page.getByRole('button', { name: /Продолжить|Continue/ }).click();
    await page.waitForTimeout(500);
    report.findings['onboarding-empty-knowledge-error'] = await page.evaluate(() => Array.from(document.querySelectorAll('[role=alert]')).map((e) => e.textContent.trim()));
    await page.locator('#onboarding-knowledge').fill('Barbershop 21 — стрижки в Тбилиси. Стрижка — 40 GEL. Работаем ежедневно 10:00–21:00. Телефон +995 595 00 00 00.');
    await page.getByRole('button', { name: /Продолжить|Continue/ }).click();
    await page.waitForTimeout(700);
    await snap(page, 'onboarding-step3-desktop');
    const step3 = await page.evaluate(() => ({
      hasCopy: !!Array.from(document.querySelectorAll('button')).find((b) => /Скопировать/.test(b.textContent || '')),
      keyMasked: (document.body.textContent || '').includes('sk_live_audit'),
      hasPricingLink: !!Array.from(document.querySelectorAll('a')).find((a) => (a.getAttribute('href') || '').includes('pricing')),
      hasSkip: !!Array.from(document.querySelectorAll('button')).find((b) => /Пропустить|Закрыть|Назад в кабинет/.test(b.textContent || '')),
    }));
    report.findings['onboarding-step3'] = step3;
    // finish
    await page.getByRole('button', { name: /Скрипт скопирован|Finish|Готово/ }).click().catch(async () => {
      await page.getByRole('button', { name: /Продолжить|Continue/ }).click().catch(() => {});
    });
    await page.waitForTimeout(1200);
    await snap(page, 'dashboard-overview-desktop');
    await measure(page, 'dashboard-overview-desktop');
    if (errors.length) report.findings['console-onboarding'] = errors.slice(0, 5);
    await ctx.close();
  }

  // Onboarding mobile
  {
    const state = { account: { ...account }, usage: usage(0) };
    const { ctx, page } = await openPage(browser, '/dashboard', {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      mock: async (context, p) => { await seedAuth(context, state.account); await mockAccountApi(p, () => state); },
      wait: 2200,
    });
    await snap(page, 'onboarding-step1-mobile');
    await measure(page, 'onboarding-step1-mobile');
    await ctx.close();
  }

  // Dashboard completed, exhausted usage → crypto modal states
  {
    const done = { ...account, knowledge: 'Barbershop 21 — стрижки в Тбилиси.', onboarding: { clinicName: true, knowledge: true, snippet: true } };
    const state = { account: { ...done }, usage: usage(200, true) };
    const { ctx, page, errors } = await openPage(browser, '/dashboard', {
      viewport: { width: 1440, height: 900 },
      mock: async (context, p) => {
        await seedAuth(context, state.account);
        await mockAccountApi(p, () => state);
        await p.route('**/api/payments/blockbee/create*', async (route) => {
          await route.fulfill({
            status: 200, contentType: 'application/json',
            body: JSON.stringify({
              address: 'TXk9aBcDeFgHiJkLmNoPqRsTuVwXyZ12345', asset: 'USDT', network: 'TRC20 (Tron)',
              amountUsd: 49, qr: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><rect x="20" y="20" width="60" height="60" fill="#000"/><rect x="120" y="20" width="60" height="60" fill="#000"/><rect x="20" y="120" width="60" height="60" fill="#000"/><rect x="120" y="120" width="30" height="30" fill="#000"/></svg>').toString('base64'),
              expiresAt: new Date(Date.now() + 30 * 60000).toISOString(), minimumCoin: 49,
            }),
          });
        });
      },
      wait: 2400,
    });
    await snap(page, 'dashboard-overview-exhausted-desktop', { fullPage: true });
    const btn = page.getByRole('button', { name: /Оплатить криптой/ });
    if (await btn.count()) {
      await btn.first().click();
      await page.waitForTimeout(1200);
      await snap(page, 'crypto-checkout-ready-desktop');
      await measure(page, 'crypto-checkout-ready-desktop');
      // plan switch
      await page.getByRole('radio', { name: /Рост|Growth/ }).click().catch(() => {});
      await page.waitForTimeout(700);
      // paid state: flip plan and wait for poll
      state.account.plan = 'growth'; state.usage = usage(200, false, 'growth');
      await page.waitForTimeout(9000);
      await snap(page, 'crypto-checkout-paid-desktop');
    } else {
      report.findings['crypto-button'] = 'not found';
    }
    if (errors.length) report.findings['console-crypto'] = errors.slice(0, 5);

    // mobile modal
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await snap(page, 'crypto-checkout-ready-mobile');
    const geo = await page.evaluate(() => {
      const d = document.querySelector('[role=dialog]');
      const r = d && d.getBoundingClientRect();
      return r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), vh: window.innerHeight, overflow: document.documentElement.scrollWidth > window.innerWidth } : null;
    });
    report.findings['crypto-mobile-geometry'] = geo;
    await ctx.close();
  }

  // Crypto error state + not configured
  for (const [status, tag] of [[500, 'error'], [503, 'not-configured']]) {
    const done = { ...account, onboarding: { clinicName: true, knowledge: true, snippet: true } };
    const state = { account: { ...done }, usage: usage(200, true) };
    const { ctx, page } = await openPage(browser, '/dashboard', {
      viewport: { width: 1440, height: 900 },
      mock: async (context, p) => {
        await seedAuth(context, state.account);
        await mockAccountApi(p, () => state);
        await p.route('**/api/payments/blockbee/create*', async (route) => {
          await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: status === 500 ? 'boom' : undefined }) });
        });
      },
      wait: 2200,
    });
    const btn = page.getByRole('button', { name: /Оплатить криптой/ });
    if (await btn.count()) {
      await btn.first().click();
      await page.waitForTimeout(1200);
      await snap(page, `crypto-checkout-${tag}`);
      report.findings[`crypto-${tag}-text`] = await page.evaluate(() => (document.querySelector('[role=dialog]')?.textContent || '').trim().slice(0, 300));
    }
    await ctx.close();
  }

  // Dashboard with API failure (500) — what happens?
  {
    const done = { ...account, onboarding: { clinicName: true, knowledge: true, snippet: true } };
    const { ctx, page } = await openPage(browser, '/dashboard', {
      viewport: { width: 1440, height: 900 },
      mock: async (context, p) => {
        await seedAuth(context, done);
        await p.route('**/api/account/me*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"db down"}' }));
      },
      wait: 2200,
    });
    await page.waitForTimeout(1500);
    report.findings['dashboard-api-500-url'] = page.url();
    await snap(page, 'dashboard-api-500');
    await ctx.close();
  }

  // Widget chat error (abort) and config abort
  {
    const { ctx, page } = await openPage(browser, '/demo/restaurant', { viewport: { width: 1440, height: 900 }, wait: 2500 });
    await page.route('**/api/widget/chat/**', (route) => route.abort());
    const launcher = page.locator('[data-mono-widget] .launcher');
    if (await launcher.count()) {
      await launcher.first().click({ force: true });
      await page.waitForTimeout(800);
      const input = page.locator('[data-mono-widget] .input');
      if (await input.count()) {
        await input.first().fill('Сколько стоит хинкали?');
        await input.first().press('Enter');
        await page.waitForTimeout(2500);
        await snap(page, 'widget-chat-error');
        report.findings['widget-chat-error-text'] = await page.evaluate(() => {
          const host = document.querySelector('[data-mono-widget]');
          const sr = host && host.shadowRoot;
          return sr ? Array.from(sr.querySelectorAll('.message,.msg,.error')).map((e) => e.textContent.trim()).slice(-4) : null;
        });
      }
    }
    await ctx.close();
  }

  {
    const { ctx, page } = await openPage(browser, '/concierge', { viewport: { width: 1440, height: 900 }, wait: 900, mock: async (context, p) => { await p.route('**/api/widget/config/**', (route) => route.abort()); } });
    await page.waitForTimeout(2500);
    const launcher = page.locator('[data-mono-widget] .launcher');
    if (await launcher.count()) {
      await launcher.first().click({ force: true });
      await page.waitForTimeout(900);
      await snap(page, 'widget-config-fallback');
      report.findings['widget-config-fallback-text'] = await page.evaluate(() => {
        const host = document.querySelector('[data-mono-widget]');
        const sr = host && host.shadowRoot;
        return sr ? sr.textContent.replace(/\s+/g, ' ').trim().slice(0, 300) : null;
      });
    }
    await ctx.close();
  }

  // Reduced motion + 200% zoom-ish? check media query behavior of widget (CSS)
  {
    const { ctx, page } = await openPage(browser, '/concierge', { viewport: { width: 390, height: 844 }, isMobile: true, reducedMotion: 'reduce', wait: 1800 });
    const anim = await page.evaluate(() => {
      const host = document.querySelector('[data-mono-widget]');
      const sr = host && host.shadowRoot;
      const panel = sr && sr.querySelector('.panel');
      return panel ? { animationName: getComputedStyle(panel).animationName, transition: getComputedStyle(panel).transition } : null;
    });
    report.findings['widget-reduced-motion'] = anim;
    await ctx.close();
  }
} finally {
  await browser.close();
}

fs.writeFileSync(path.join(OUT, '..', 'ux-measurements.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ shots: report.shots.length, pages: Object.keys(report.pages).length }, null, 2));
console.log(report.shots.join('\n'));
