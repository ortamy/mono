/**
 * E2E-проверка встраиваемого виджета на изолированной HTML-странице.
 *
 * Сценарий 1 (same-origin): страница `public/test-embed.html` открыта с Next-сервера,
 *   который отдаёт и статику, и `/api/widget/*`. Проверяем полный путь: лаунчер →
 *   окно чата → вопрос «Сколько стоит чистка?» → ответ бота → скриншот.
 * Сценарий 2 (cross-origin): та же страница отдаётся статическим сервером
 *   (`npx serve public`), а запросы виджета идут на другой origin через
 *   `data-api-base`. Проверяем, что CORS-заголовки реально приходят и в консоли
 *   нет CORS-ошибок.
 *
 * Запуск (оба сервера уже подняты):
 *   npx serve public -l 5500
 *   npx next dev -p 3211
 *   node tests/e2e/widget-embed.e2e.mjs
 *
 * Переменные окружения:
 *   WIDGET_E2E_APP_URL       — origin Next-сервера с API (по умолчанию http://localhost:3211)
 *   WIDGET_E2E_STATIC_URL    — origin `npx serve public` (по умолчанию http://localhost:5500)
 *   WIDGET_E2E_SCREENSHOT    — путь для скриншота (по умолчанию tmp-shots/widget-embed-e2e.png)
 *   WIDGET_E2E_HEADLESS=0    — показать браузер
 */

import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const APP_URL = stripTrailingSlash(process.env.WIDGET_E2E_APP_URL || 'http://localhost:3211');
const STATIC_URL = stripTrailingSlash(process.env.WIDGET_E2E_STATIC_URL || 'http://localhost:5500');
const SCREENSHOT_PATH = resolve(process.env.WIDGET_E2E_SCREENSHOT || 'tmp-shots/widget-embed-e2e.png');
const CROSS_ORIGIN_SCREENSHOT_PATH = SCREENSHOT_PATH.replace(/\.png$/i, '-crossorigin.png');
const REPORT_PATH = resolve('tmp-shots/widget-embed-e2e-report.json');
const HEADLESS = process.env.WIDGET_E2E_HEADLESS !== '0';

const QUESTION = 'Сколько стоит чистка?';
/** Цена из базы знаний клиники: «чистка зубов от 100 GEL». */
const PRICE_PATTERN = /\b100\b|GEL|лари|₾/i;
const CORS_PATTERN = /CORS|Access-Control|cross-origin/i;
const API_URL_PATTERN = /\/api\/(?:widget|analytics)\//;
const CHAT_TIMEOUT = 150_000;

const results = {
  startedAt: new Date().toISOString(),
  appUrl: APP_URL,
  staticUrl: STATIC_URL,
  screenshot: SCREENSHOT_PATH,
  scenarios: {},
};

function stripTrailingSlash(value) {
  return String(value).replace(/\/+$/, '');
}

function joinUrl(base, path) {
  return base + (path.startsWith('/') ? path : `/${path}`);
}

function title(text) {
  console.log(`\n[e2e] ${text}`);
}

/**
 * Собирает всё, что нужно для проверок «без ошибок»:
 * консоль, необработанные исключения, упавшие запросы и ответы API.
 */
function watchPage(page) {
  const diag = {
    consoleErrors: [],
    corsErrors: [],
    pageErrors: [],
    requestFailures: [],
    apiResponses: [],
  };

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    const url = message.location().url;
    diag.consoleErrors.push({ text, url });
    if (CORS_PATTERN.test(text)) diag.corsErrors.push({ text, url });
  });

  page.on('pageerror', (error) => {
    diag.pageErrors.push(error.message);
  });

  page.on('requestfailed', (request) => {
    diag.requestFailures.push({
      url: request.url(),
      method: request.method(),
      error: request.failure()?.errorText || 'unknown',
    });
  });

  page.on('response', (response) => {
    const url = response.url();
    if (!API_URL_PATTERN.test(url)) return;
    diag.apiResponses.push({
      url,
      method: response.request().method(),
      status: response.status(),
      accessControlAllowOrigin: response.headers()['access-control-allow-origin'] || null,
    });
  });

  return diag;
}

function apiResponsesMatching(diag, path) {
  return diag.apiResponses.filter((entry) => entry.url.includes(path));
}

/** Общие проверки: ни CORS-ошибок, ни uncaught-исключений, ни упавших API-запросов. */
function assertClean(diag, label) {
  assert.deepEqual(diag.corsErrors, [], `${label}: CORS-ошибки в консоли`);
  assert.deepEqual(diag.pageErrors, [], `${label}: необработанные исключения на странице`);
  assert.deepEqual(diag.consoleErrors, [], `${label}: ошибки в консоли`);

  const failedApi = diag.requestFailures.filter((entry) => API_URL_PATTERN.test(entry.url));
  assert.deepEqual(failedApi, [], `${label}: упавшие запросы к API`);
  const failedWidget = diag.requestFailures.filter((entry) => /\/widget\.js(?:\?|$)/.test(entry.url));
  assert.deepEqual(failedWidget, [], `${label}: виджет не загрузился`);

  for (const response of diag.apiResponses) {
    assert.ok(
      response.status < 400,
      `${label}: ${response.method} ${response.url} → HTTP ${response.status}`,
    );
  }
}

function waitForAssistantReply(page, label) {
  return page.waitForFunction(
    () => {
      const host = Array.from(document.querySelectorAll('*')).find((node) => node.shadowRoot);
      const root = host?.shadowRoot;
      if (!root) return false;
      const typing = root.querySelector('.typing');
      const assistants = root.querySelectorAll('.msg.assistant');
      return !typing && assistants.length >= 2;
    },
    undefined,
    { timeout: CHAT_TIMEOUT, polling: 250 },
  ).catch((error) => {
    throw new Error(`${label}: бот не ответил за ${CHAT_TIMEOUT / 1000} с (${error.message.split('\n')[0]})`);
  });
}

async function openWidget(page, label) {
  const launcher = page.locator('button.launcher');
  await launcher.waitFor({ state: 'visible', timeout: 20_000 });
  await launcher.click();

  const panel = page.locator('div.panel');
  await panel.waitFor({ state: 'visible', timeout: 10_000 });

  const greeting = page.locator('.msg.assistant').first();
  await greeting.waitFor({ state: 'visible', timeout: 15_000 });
  const greetingText = (await greeting.innerText()).trim();
  assert.ok(greetingText.length > 0, `${label}: пустое приветствие`);
  return { launcher, panel, greetingText };
}

async function askPrice(page, diag, label) {
  const input = page.locator('input.input');
  await input.waitFor({ state: 'visible', timeout: 10_000 });
  await input.fill(QUESTION);
  assert.equal(await input.inputValue(), QUESTION, `${label}: вопрос не попал в поле`);

  const chatResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/widget/chat/') && response.request().method() === 'POST',
    { timeout: CHAT_TIMEOUT },
  );

  await input.press('Enter');

  const chatResponse = await chatResponsePromise;
  assert.equal(chatResponse.status(), 200, `${label}: POST /api/widget/chat/ вернул ${chatResponse.status()}`);
  const payload = await chatResponse.json();
  assert.equal(typeof payload.reply, 'string', `${label}: в ответе чата нет reply`);
  assert.ok(payload.reply.trim().length > 0, `${label}: пустой reply`);
  assert.match(payload.reply, PRICE_PATTERN, `${label}: ответ не содержит цену из базы знаний`);

  await waitForAssistantReply(page, label);
  assert.equal(await page.locator('.msg.error').count(), 0, `${label}: в чате показана ошибка`);

  const assistantMessages = page.locator('.msg.assistant');
  const assistantCount = await assistantMessages.count();
  assert.ok(assistantCount >= 2, `${label}: ожидалось приветствие + ответ, найдено ${assistantCount}`);

  const uiReply = (await assistantMessages.last().innerText()).trim();
  assert.match(uiReply, PRICE_PATTERN, `${label}: в интерфейсе нет цены`);

  return { payloadReply: payload.reply.trim(), uiReply, chatResponse };
}

async function scenarioSameOrigin(browser) {
  title(`Сценарий 1/2: страница с Next-сервера ${APP_URL}`);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  const diag = watchPage(page);

  const configPromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/widget/config/') && response.request().method() === 'GET',
    { timeout: 30_000 },
  );

  const pageUrl = joinUrl(APP_URL, '/test-embed.html');
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });

  const configResponse = await configPromise;
  assert.equal(configResponse.status(), 200, 'GET /api/widget/config/ не вернул 200');
  const config = await configResponse.json();
  assert.match(String(config.name || ''), /Dental House/i, 'конфиг пришёл не от Dental House');
  title(`конфиг клиента: ${config.name}`);

  const { greetingText } = await openWidget(page, 'same-origin');
  assert.match(greetingText, /Dental House/i, 'приветствие не из конфига клиента');
  title(`приветствие: ${greetingText}`);

  // Небольшая пауза, чтобы fire-and-forget аналитика открытия успела уйти.
  await page.waitForTimeout(500);

  const { payloadReply, uiReply } = await askPrice(page, diag, 'same-origin');
  console.log(`[e2e] ответ API: ${payloadReply}`);
  console.log(`[e2e] ответ в интерфейсе: ${uiReply}`);

  mkdirSync(dirname(SCREENSHOT_PATH), { recursive: true });
  await page.screenshot({ path: SCREENSHOT_PATH });
  console.log(`[e2e] скриншот: ${SCREENSHOT_PATH}`);

  await page.waitForTimeout(500);
  assertClean(diag, 'same-origin');

  const openedEvent = apiResponsesMatching(diag, '/api/analytics/track/');
  assert.ok(openedEvent.length > 0, 'same-origin: виджет не отправил событие открытия');

  results.scenarios.sameOrigin = {
    pageUrl,
    config: { status: configResponse.status(), name: config.name },
    greetingText,
    reply: payloadReply,
    uiReply,
    screenshot: SCREENSHOT_PATH,
    apiResponses: diag.apiResponses,
    consoleErrors: diag.consoleErrors,
  };

  await context.close();
  return results.scenarios.sameOrigin;
}

async function scenarioCrossOrigin(browser) {
  title(`Сценарий 2/2: статическая страница ${STATIC_URL} → API ${APP_URL} (проверка CORS)`);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  const diag = watchPage(page);

  const pageUrl = joinUrl(STATIC_URL, '/test-embed.html');

  /**
   * В файле сниппет ровно такой, как в задаче, — без data-api-base. Для сценария
   * «чужой статический сервер» добавляем атрибут только в отдаваемый браузеру
   * HTML: страница остаётся той же, а API живёт на другом origin.
   */
  await page.route(pageUrl, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const patched = html.replace(
      'data-api-key="sk_test_dental_123"',
      `data-api-key="sk_test_dental_123" data-api-base="${APP_URL}"`,
    );
    assert.notEqual(patched, html, 'cross-origin: не удалось подставить data-api-base в HTML');
    const headers = { ...response.headers() };
    delete headers['content-length'];
    delete headers['content-encoding'];
    await route.fulfill({ status: response.status(), headers, body: patched });
  });

  const configPromise = page.waitForResponse(
    (response) =>
      response.url().startsWith(APP_URL) &&
      response.url().includes('/api/widget/config/') &&
      response.request().method() === 'GET',
    { timeout: 30_000 },
  );

  await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });

  const configResponse = await configPromise;
  assert.equal(configResponse.status(), 200, 'cross-origin: конфиг не загрузился');
  assert.equal(
    configResponse.headers()['access-control-allow-origin'],
    '*',
    'cross-origin: у конфига нет Access-Control-Allow-Origin',
  );
  const config = await configResponse.json();
  assert.match(String(config.name || ''), /Dental House/i, 'cross-origin: конфиг пришёл не от Dental House');

  // Открытие виджета: POST /api/analytics/track/ требует preflight — проверяем его CORS.
  const analyticsPromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/analytics/track/') && response.request().method() === 'POST',
    { timeout: 20_000 },
  );
  const launcher = page.locator('button.launcher');
  await launcher.waitFor({ state: 'visible', timeout: 20_000 });
  await launcher.click();
  await page.locator('div.panel').waitFor({ state: 'visible', timeout: 10_000 });
  const analyticsResponse = await analyticsPromise;
  assert.ok(
    analyticsResponse.status() < 400,
    `cross-origin: analytics вернул ${analyticsResponse.status()}`,
  );
  assert.equal(
    analyticsResponse.headers()['access-control-allow-origin'],
    '*',
    'cross-origin: у analytics нет Access-Control-Allow-Origin',
  );

  const { payloadReply, uiReply, chatResponse } = await askPrice(page, diag, 'cross-origin');
  assert.equal(
    chatResponse.headers()['access-control-allow-origin'],
    '*',
    'cross-origin: у ответа чата нет Access-Control-Allow-Origin',
  );
  console.log(`[e2e] cross-origin ответ: ${payloadReply}`);

  mkdirSync(dirname(CROSS_ORIGIN_SCREENSHOT_PATH), { recursive: true });
  await page.screenshot({ path: CROSS_ORIGIN_SCREENSHOT_PATH });
  console.log(`[e2e] скриншот со статической страницы: ${CROSS_ORIGIN_SCREENSHOT_PATH}`);

  await page.waitForTimeout(500);
  assertClean(diag, 'cross-origin');

  const chatApiResponses = apiResponsesMatching(diag, '/api/widget/chat/');
  assert.ok(
    chatApiResponses.some((entry) => entry.accessControlAllowOrigin === '*'),
    'cross-origin: ответ чата без Access-Control-Allow-Origin',
  );

  results.scenarios.crossOrigin = {
    pageUrl,
    config: {
      status: configResponse.status(),
      name: config.name,
      accessControlAllowOrigin: configResponse.headers()['access-control-allow-origin'],
    },
    analytics: {
      status: analyticsResponse.status(),
      accessControlAllowOrigin: analyticsResponse.headers()['access-control-allow-origin'],
    },
    chat: {
      status: chatResponse.status(),
      accessControlAllowOrigin: chatResponse.headers()['access-control-allow-origin'],
      reply: payloadReply,
      uiReply,
    },
    screenshot: CROSS_ORIGIN_SCREENSHOT_PATH,
    apiResponses: diag.apiResponses,
    consoleErrors: diag.consoleErrors,
  };

  await context.close();
  return results.scenarios.crossOrigin;
}

async function main() {
  /**
   * Chrome 142+ включает Local Network Access: запрос со страницы на loopback
   * хосте к другому loopback-порту требует интерактивного разрешения, которого
   * в headless нет. Это отдельная от CORS проверка (permission, а не
   * same-origin policy), и в браузере пользователя она всплывает диалогом.
   * Для теста отключаем только её; preflight и Access-Control-* остаются
   * полностью включёнными, иначе сценарий 2 упал бы на CORS.
   */
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: HEADLESS,
    args: ['--disable-features=LocalNetworkAccessChecks'],
  });
  const startedAt = Date.now();

  try {
    await scenarioSameOrigin(browser);
    await scenarioCrossOrigin(browser);
  } finally {
    await browser.close();
  }

  results.durationMs = Date.now() - startedAt;
  results.finishedAt = new Date().toISOString();
  results.status = 'passed';
  mkdirSync(dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${JSON.stringify(results, null, 2)}\n`, 'utf8');

  title(`PASS: оба сценария зелёные за ${(results.durationMs / 1000).toFixed(1)} с`);
  console.log(`[e2e] отчёт: ${REPORT_PATH}`);
  console.log(`[e2e] скриншот (Next-origin): ${SCREENSHOT_PATH}`);
  console.log(`[e2e] скриншот (npx serve public): ${CROSS_ORIGIN_SCREENSHOT_PATH}`);
}

main().catch((error) => {
  results.status = 'failed';
  results.error = error instanceof Error ? error.stack || error.message : String(error);
  results.finishedAt = new Date().toISOString();
  try {
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  } catch {
    /* отчёт не должен скрывать исходную ошибку */
  }
  console.error('\n[e2e] FAIL');
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exitCode = 1;
});
