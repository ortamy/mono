/**
 * E2E: WebMCP-инструмент подготовки записи в vanilla-виджете.
 *
 * Что проверяем (и почему это нельзя проверить юнитами):
 *   • `public/widget.js` регистрирует инструмент из `config.webmcp` — схему и
 *     описание присылает сервер, скрипт только регистрирует;
 *   • вызов инструмента открывает виджет и рисует ту же панель записи, что
 *     пришла бы из чата (видимый эффект, а не «тихий» запрос);
 *   • инструмент НЕ создаёт бронь: запрос уходит только в `/api/widget/prepare/`,
 *     а `/api/widget/chat/` (там живёт `booking_confirm`) не вызывается вовсе;
 *   • ответ агента — готовая строка `tool_output` от сервера, без «записано».
 *
 * Заглушка `document.modelContext` вместо флага #enable-webmcp-testing: так тест
 * детерминирован и не зависит от версии Chrome и токена origin trial. Настоящий
 * агент проверяется руками по чек-листу из
 * .arch-notes/2026-11-21-webmcp-preflight.md.
 *
 * Запуск:
 *   npm run test:e2e:webmcp-booking
 *   WEBMCP_E2E_HEADLESS=0 npm run test:e2e:webmcp-booking
 */
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const HEADLESS = process.env.WEBMCP_E2E_HEADLESS !== '0';

/**
 * Панель, которую «собрал сервер». Форма — ровно то, что отдаёт
 * `/api/widget/prepare/`: один booking_canvas с selection и prefill.
 */
const canvasBlock = {
  type: 'booking_canvas',
  version: 1,
  id: 'bc_webmcp_e2e',
  props: {
    mode: 'booking',
    lang: 'ru',
    service: { name: 'Профессиональная чистка', durationMin: 45, priceText: '100 GEL' },
    days: [
      { date: '2026-11-23', label: '23.11 (пн)', slots: [{ time: '10:00' }, { time: '11:00' }] },
      { date: '2026-11-24', label: '24.11 (вт)', slots: [{ time: '15:00' }] },
    ],
    selection: { date: '2026-11-23', time: '11:00' },
    prefill: { name: 'Анна', phone: '+995 555 11 22 33' },
    policy: 'confirmed',
    generatedAt: new Date().toISOString(),
  },
};

const prepareResponse = {
  ok: true,
  ui_version: 1,
  ui: [canvasBlock],
  slots: [
    { date: '2026-11-23', times: ['10:00', '11:00'] },
    { date: '2026-11-24', times: ['15:00'] },
  ],
  reply: 'Выберите время — данные уже заполнены.',
  tool_output: JSON.stringify({
    ok: true,
    service: 'Профессиональная чистка',
    panel: 'opened',
    days: [
      { date: '2026-11-23', times: ['10:00', '11:00'] },
      { date: '2026-11-24', times: ['15:00'] },
    ],
    selected: { date: '2026-11-23', time: '11:00' },
    note: 'The visitor must confirm the booking in the panel.',
  }),
};

const prepareTool = {
  name: 'mono_prepare_booking',
  description:
    'Opens the booking panel for this company with the service, preferred date/time and contact details filled in, and returns the next free slots. It does NOT create a booking: the visitor confirms in the panel.',
  inputSchema: {
    type: 'object',
    properties: {
      service: { type: 'string', description: 'Service or treatment the visitor wants' },
      date: { type: 'string', description: 'Preferred date as YYYY-MM-DD' },
      time: { type: 'string', description: 'Preferred time as HH:MM' },
      name: { type: 'string', description: 'Visitor name, if already known' },
      phone: { type: 'string', description: 'Visitor phone, if already known' },
    },
    required: ['service'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false },
};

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
  return new Promise((resolve) => server.listen(0, 'localhost', () => resolve(server)));
}

const server = await startStaticServer();
const base = `http://localhost:${server.address().port}`;

let browser;
try {
  browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ viewport: { width: 420, height: 900 } });

  // Заглушка WebMCP: тот же интерфейс, что читает widget.js.
  await context.addInitScript(() => {
    const tools = [];
    window.__webmcpTools = tools;
    const modelContext = {
      async registerTool(tool, options = {}) {
        const entry = { tool, options };
        tools.push(entry);
        options.signal?.addEventListener(
          'abort',
          () => {
            const index = tools.indexOf(entry);
            if (index >= 0) tools.splice(index, 1);
          },
          { once: true },
        );
        return undefined;
      },
    };
    try {
      Object.defineProperty(document, 'modelContext', {
        value: modelContext,
        configurable: true,
        writable: true,
      });
    } catch {
      document.modelContext = modelContext;
    }
  });

  const page = await context.newPage();
  const state = { prepares: [], chats: 0 };
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));

  await page.route('**/api/widget/config/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'Dental House',
        greeting: 'Здравствуйте! Чем помочь?',
        lang: 'ru',
        mode: 'booking',
        theme: { primaryColor: '#0d9488', bgColor: '#0a0a0a', textColor: '#ffffff' },
        quickReplies: [],
        webmcp: { enabled: true, tools: [prepareTool] },
      }),
    }),
  );

  await page.route('**/api/widget/prepare/**', (route) => {
    state.prepares.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(prepareResponse),
    });
  });

  // Любой поход в чат — это уже запись (booking_confirm): в этом тесте его быть
  // не должно. Отвечаем ошибкой, чтобы случайный вызов был виден.
  await page.route('**/api/widget/chat/**', (route) => {
    state.chats += 1;
    return route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'chat must not be called by prepare' }),
    });
  });

  await page.route('**/api/analytics/track/**', (route) => route.fulfill({ status: 204, body: '' }));

  await page.goto(`${base}/test-widget.html`, { waitUntil: 'domcontentloaded' });

  await page.waitForFunction(() => (window.__webmcpTools?.length ?? 0) > 0, null, {
    timeout: 30_000,
  });

  const registered = await page.evaluate(() => {
    const [{ tool, options }] = window.__webmcpTools;
    return {
      name: tool.name,
      description: tool.description,
      schema: tool.inputSchema,
      annotations: tool.annotations,
      hasSignal: options?.signal instanceof AbortSignal,
    };
  });

  assert.equal(registered.name, 'mono_prepare_booking', 'tool name comes from config');
  assert.deepEqual(registered.schema.required, ['service'], 'single required argument');
  assert.equal(registered.schema.additionalProperties, false, 'no free-form fields');
  assert.equal(registered.annotations.readOnlyHint, true, 'read-only hint');
  assert.equal(registered.annotations.consequentialHint, false, 'no consequential action');
  assert.ok(registered.hasSignal, 'registered with an AbortSignal (lifecycle-managed)');

  // Вызов инструмента так, как это сделал бы агент.
  const toolText = await page.evaluate(async () => {
    const [{ tool }] = window.__webmcpTools;
    return tool.execute(
      {
        service: 'Профессиональная чистка',
        date: '2026-11-23',
        time: '11:00',
        name: 'Анна',
        phone: '+995 555 11 22 33',
      },
      { signal: new AbortController().signal },
    );
  });

  const output = JSON.parse(toolText);
  assert.equal(output.ok, true, 'tool reports success');
  assert.equal(output.panel, 'opened', 'panel is opened');
  assert.equal(output.selected.time, '11:00', 'selected slot is echoed');
  assert.ok(toolText.length <= 1500, 'output fits the 1.5k budget');

  assert.equal(state.prepares.length, 1, 'exactly one prepare request');
  const body = state.prepares[0];
  assert.equal(body.api_key, '3f9c1e4a-7b2d-4c8e-9a51-0d6b2f7c8e13', 'api key comes from the snippet');
  assert.equal(body.service, 'Профессиональная чистка', 'service is forwarded');
  assert.equal(body.time, '11:00', 'time is forwarded');
  assert.equal(body.phone, '+995 555 11 22 33', 'phone is forwarded');
  assert.equal(state.chats, 0, 'prepare never calls the chat/booking endpoint');

  // Видимый эффект: виджет открыт, панель с выбранным временем нарисована.
  await page.locator('[data-mono-widget]').first().waitFor({ state: 'attached', timeout: 15_000 });
  await page.getByText('11:00', { exact: true }).first().waitFor({ state: 'visible', timeout: 15_000 });

  // Снятие при повторной загрузке конфига не создаёт второй регистрации:
  // applyConfig вызывается и на смене языка.
  assert.equal(await page.evaluate(() => window.__webmcpTools.length), 1, 'no duplicate registration');

  const pageErrors = consoleErrors.filter((text) => text.startsWith('pageerror:'));
  assert.deepEqual(pageErrors, [], 'no uncaught page errors');

  console.log('ok   webmcp booking: registered from config, opens the panel, never writes');
} catch (error) {
  console.error('\nFAIL webmcp booking e2e:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  server.close();
}
