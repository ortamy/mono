/**
 * Widget v2 E2E без Next-сервера: статический сервер отдаёт `public/widget.js`,
 * API-роуты подменяются через Playwright. Так проверяются все три UI-блока,
 * клавиатура, мобильный viewport, fallback и события — без LLM и Telegram.
 *
 * Запуск:
 *   node tests/e2e/widget-v2.e2e.mjs
 *   WIDGET_E2E_HEADLESS=0 node tests/e2e/widget-v2.e2e.mjs
 */
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import QRCode from 'qrcode';

const ROOT = process.cwd();
const HEADLESS = process.env.WIDGET_E2E_HEADLESS !== '0';

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    const file = pathname === '/' ? 'test-widget.html' : pathname.replace(/^\//, '');
    const target = join(ROOT, 'public', file);
    try {
      if (!statSync(target).isFile()) throw new Error('not a file');
      res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/html');
      createReadStream(target).pipe(res);
    } catch {
      res.statusCode = 404;
      res.end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const server = await startStaticServer();
const BASE = `http://127.0.0.1:${server.address().port}`;
const qr = await QRCode.toDataURL('DH-E2ABC|2026-11-05|14:00|Cleaning', { width: 96 });

const canvasBlock = {
  type: 'booking_canvas',
  version: 1,
  id: 'canvas_e2e',
  props: {
    mode: 'booking',
    lang: 'ru',
    service: { name: 'Профессиональная чистка', durationMin: 45, priceText: '100 GEL' },
    days: [
      { date: '2026-11-05', label: '05.11 (чт)', slots: [{ time: '10:00' }, { time: '11:00' }] },
      { date: '2026-11-06', label: '06.11 (пт)', slots: [{ time: '15:00' }] },
    ],
    policy: 'request',
    generatedAt: new Date().toISOString(),
    prefill: { name: 'Анна', phone: '+995 555 11 22 33' },
  },
};

function passBlock(action, lang = 'ru') {
  return {
    type: 'appointment_pass',
    version: 1,
    id: 'pass_e2e1',
    props: {
      status: 'requested',
      reference: 'DH-E2ABC',
      lang,
      appointment: {
        date: action.date,
        time: action.time,
        service: action.service,
        durationMin: 45,
        phoneMasked: '+995 *** ** 33',
      },
      qr: { dataUrl: qr, alt: 'QR-код записи', text: 'DH-E2ABC|2026-11-05|14:00|Cleaning' },
      actions: [
        { id: 'ics', label: lang === 'en' ? 'Add to calendar' : 'В календарь' },
        { id: 'qr', label: lang === 'en' ? 'Show QR' : 'Показать QR' },
        { id: 'reschedule', label: lang === 'en' ? 'Reschedule' : 'Перенести' },
      ],
      createdAt: new Date().toISOString(),
    },
  };
}

function handoffBlock() {
  return {
    type: 'handoff',
    version: 1,
    id: 'ho_e2e',
    props: {
      status: 'waiting_manager',
      lang: 'ru',
      manager: { name: 'Нино', role: 'администратор', responseTimeText: 'обычно за 2 минуты' },
      reasonCategory: 'requested',
      startedAt: new Date().toISOString(),
      typing: false,
    },
  };
}

async function newPage(browser, { lang = 'ru', viewport = { width: 420, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const state = { actions: [], events: [], managerMessages: [] };

  await page.route('**/api/widget/config/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: lang === 'en' ? 'Dental House' : 'Dental House',
        welcomeMessage: lang === 'en' ? 'Hello! How can I help?' : 'Здравствуйте! Чем помочь?',
        theme: { primaryColor: '#0d9488', bgColor: '#0a0a0a', textColor: '#ffffff' },
        quickReplies: [],
        lang,
        manager: { name: 'Нино', role: 'администратор', responseTimeText: 'обычно за 2 минуты' },
      }),
    }),
  );

  await page.route('**/api/widget/chat/**', async (route) => {
    const body = route.request().postDataJSON();
    if (body && body.action) {
      state.actions.push(body);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'booking_card',
          reply: lang === 'en' ? 'Done! You are booked.' : 'Готово! Записал вас.',
          reference: 'DH-E2ABC',
          appointment: {
            name: body.action.name,
            phone: body.action.phone,
            date: `${body.action.date}, ${body.action.time}`,
            time: body.action.time,
            service: body.action.service,
          },
          ui_version: 1,
          ui: [passBlock(body.action, lang)],
        }),
      });
      return;
    }

    const message = String(body?.message || '');
    if (message.includes('менеджер')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'human_escalation',
          status: 'waiting_manager',
          reply: 'Передаю администратору.',
          reason: 'Клиент просит менеджера',
          ui_version: 1,
          ui: [handoffBlock()],
        }),
      });
      return;
    }

    if (message.includes('fallback')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'booking_card',
          reply: 'Legacy card fallback.',
          reference: 'DH-LEGACY',
          appointment: {
            name: 'Анна',
            phone: '+995 555 11 22 33',
            date: '2026-11-05, 14:00',
            time: '14:00',
            service: 'чистка',
          },
          ui_version: 1,
          ui: [{ type: 'unknown_block', version: 1, id: 'unknown_1', props: {} }],
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reply: lang === 'en' ? 'Choose a time.' : 'Выберите время.',
        ui_version: 1,
        ui: [canvasBlock],
      }),
    });
  });

  await page.route('**/api/widget/messages/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'waiting_manager', waiting: true, messages: state.managerMessages }),
    }),
  );

  await page.route('**/api/analytics/track/**', (route) => {
    state.events.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });

  return { context, page, state };
}

async function openWidget(page) {
  await page.goto(`${BASE}/test-widget.html`, { waitUntil: 'domcontentloaded' });
  const launcher = page.locator('button.launcher');
  await launcher.waitFor({ state: 'visible', timeout: 15000 });
  await launcher.focus();
  await page.keyboard.press('Enter');
  await page.locator('div.panel').waitFor({ state: 'visible', timeout: 10000 });
}

async function send(page, text) {
  await page.locator('input.input').fill(text);
  await page.locator('input.input').press('Enter');
}

const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS });
try {
  // 1. Canvas → keyboard selection → pass.
  {
    const { context, page, state } = await newPage(browser);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await openWidget(page);
    await send(page, 'Хочу записаться на чистку');
    await page.locator('.canvas').waitFor({ state: 'visible', timeout: 10000 });

    await page.locator('.canvas-day').nth(0).focus();
    await page.keyboard.press('Enter');
    await page.locator('.canvas-time').nth(0).focus();
    await page.keyboard.press('Enter');
    await page.locator('.canvas-contact').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('.canvas-submit').focus();
    await page.keyboard.press('Enter');

    await page.locator('.pass').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('.canvas').count(), 0, 'canvas must be replaced by pass');
    const passText = await page.locator('.pass').innerText();
    assert.match(passText, /DH-E2ABC/);
    assert.match(passText, /Профессиональная/);
    assert.equal(state.actions.length, 1, 'exactly one confirm action');
    assert.equal(state.actions[0].action.type, 'booking_confirm');
    assert.equal(typeof state.actions[0].message, 'undefined', 'action must not carry message');
    assert.equal(state.actions[0].action.date, '2026-11-05');
    assert.equal(state.actions[0].action.time, '10:00');
    assert.match(String(state.actions[0].action.idempotency_key), /^[A-Za-z0-9_-]{8,64}$/);

    await page.waitForTimeout(400);
    const events = state.events.map((entry) => entry.event);
    for (const event of ['ui_block_rendered', 'slot_selected', 'pass_viewed']) {
      assert.ok(events.includes(event), `missing event ${event}: ${events.join(',')}`);
    }
    assert.deepEqual(errors, []);
    console.log('ok   canvas: keyboard, action, pass, events');
    await context.close();
  }

  // 2. Handoff → manager reply → connected.
  {
    const { context, page, state } = await newPage(browser);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openWidget(page);
    await send(page, 'Позовите менеджера');
    await page.locator('.handoff-card').waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await page.locator('.handoff-card').innerText(), /Нино/);
    assert.equal(await page.locator('.handoff-timer').count(), 1);

    state.managerMessages = [{ id: 'manager-1', text: 'Здравствуйте, я на связи.', from: 'Нино' }];
    await page.waitForTimeout(3500);
    await page.locator('.handoff-card.is-connected').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('.handoff-timer').count(), 0);
    assert.deepEqual(errors, []);
    console.log('ok   handoff: timer → connected');
    await context.close();
  }

  // 3. Unknown block + legacy card: fallback must not break chat.
  {
    const { context, page } = await newPage(browser);
    await openWidget(page);
    await send(page, 'fallback');
    await page.locator('.booking-card').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('.canvas').count(), 0);
    console.log('ok   fallback: legacy booking_card');
    await context.close();
  }

  // 4. English pass + mobile viewport.
  {
    const { context, page } = await newPage(browser, { lang: 'en', viewport: { width: 375, height: 667 } });
    await openWidget(page);
    await send(page, 'book me');
    await page.locator('.canvas').waitFor({ state: 'visible', timeout: 10000 });
    const panel = await page.locator('div.panel').boundingBox();
    assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= 375, 'panel fits mobile width');
    await page.locator('.canvas-day').nth(0).click();
    await page.locator('.canvas-time').nth(0).click();
    await page.locator('.canvas-submit').click();
    await page.locator('.pass').waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await page.locator('.pass').innerText(), /Request received/);
    assert.match(await page.locator('.pass').innerText(), /Add to calendar/);
    console.log('ok   mobile + en: canvas → pass');
    await context.close();
  }

  // 5. uiV2:false is covered by widget-booking-slots.test.mts; this E2E covers
  // the browser renderers and the action payload.
  console.log('\nWidget v2 E2E: PASS');
} finally {
  await browser.close();
  server.close();
}
