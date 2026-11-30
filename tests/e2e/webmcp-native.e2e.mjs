/**
 * Нативный smoke: настоящий Chrome + настоящий `document.modelContext`.
 *
 * Зачем отдельно от `webmcp-audit.e2e.mjs` и `webmcp-booking.e2e.mjs`. Те два
 * подставляют заглушку WebMCP, чтобы тест был детерминированным и работал в CI.
 * Здесь наоборот: никакой заглушки — ставим Chrome с флагом
 * `--enable-features=WebMCP` и проверяем, что нативный API принимает наши
 * инструменты (схему, аннотации), а вызов доходит до реального сервера.
 *
 * Это единственная проверка, которая ловит расхождение с живой спекой: заглушка
 * повторяет наше представление о ней, а Chrome — то, что реально реализовано.
 *
 * Требования:
 *   • установленный Google Chrome (channel 'chrome' в Playwright);
 *   • версия с WebMCP (проверено на 158 через `--enable-features=WebMCP`);
 *   • локальная установка Playwright (`npx playwright install` не нужен —
 *     используется системный Chrome).
 *
 * Без Chrome или без API тест печатает SKIP и выходит с кодом 0: он не должен
 * ломать CI, где Chrome с нужным флагом не гарантирован.
 *
 * Запуск:
 *   npm run test:e2e:webmcp:native
 *   WEBMCP_E2E_HEADLESS=0 npm run test:e2e:webmcp:native
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const HEADLESS = process.env.WEBMCP_E2E_HEADLESS !== '0';
const NEXT_BIN = join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

/**
 * Пропуск — не ошибка: Chrome с нужным флагом есть не всегда. Бросаем
 * исключение, чтобы сработал `finally` (закрыть браузер и убить dev-сервер), а
 * не `process.exit`, который оставил бы процесс висеть.
 */
class SkipError extends Error {}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, 'localhost', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 180_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status < 500) return;
    } catch {
      /* сервер ещё не слушает */
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Next dev server did not start within ${timeoutMs} ms: ${url}`);
}

const port = await freePort();
const base = `http://localhost:${port}`;

// WEBMCP_ENABLED нужен только инструменту аудита на /ai-search; бронь на демо
// включается флагом клиента в lib/pilot-clients.ts.
const server = spawn(process.execPath, [NEXT_BIN, 'dev', '-p', String(port)], {
  cwd: ROOT,
  env: {
    ...process.env,
    WEBMCP_ENABLED: 'true',
    NEXT_TELEMETRY_DISABLED: '1',
    PORT: String(port),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const serverLog = [];
server.stdout.on('data', (chunk) => serverLog.push(String(chunk)));
server.stderr.on('data', (chunk) => serverLog.push(String(chunk)));

let browser;
try {
  await waitForServer(`${base}/ai-search/`);

  try {
    browser = await chromium.launch({
      channel: 'chrome',
      headless: HEADLESS,
      args: ['--enable-features=WebMCP'],
    });
  } catch (error) {
    throw new SkipError(
      `системный Chrome недоступен (${error instanceof Error ? error.message.split('\n')[0] : error})`,
    );
  }

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });

  /**
   * Прокси сохраняет нативный API, но записывает регистрации: перечислить
   * инструменты со страницы нечем, а DevTools-панель из скрипта не читается.
   * Вызовы уходят в настоящий `registerTool` — иначе тест не проверял бы
   * совместимость схемы с живой спекой.
   */
  await context.addInitScript(() => {
    const tools = [];
    window.__nativeTools = tools;
    const real = document.modelContext;
    if (!real || typeof real.registerTool !== 'function') return;

    const proxy = new Proxy(real, {
      get(target, prop) {
        if (prop === 'registerTool') {
          return (tool, options) => {
            tools.push({ tool, options });
            return target.registerTool(tool, options);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    try {
      Object.defineProperty(document, 'modelContext', {
        value: proxy,
        configurable: true,
        writable: true,
      });
    } catch (error) {
      window.__nativeOverrideError = String((error && error.message) || error);
    }
  });

  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto(`${base}/ai-search/`, { waitUntil: 'domcontentloaded' });

  const support = await page.evaluate(() => ({
    api: typeof document.modelContext,
    register: typeof document.modelContext?.registerTool,
  }));
  if (support.register !== 'function') {
    throw new SkipError(`нативный document.modelContext недоступен в Chrome ${browser.version()}`);
  }

  // 1. React-инструмент аудита: регистрация и вид схемы в нативном API.
  await page.waitForFunction(
    () => (window.__nativeTools ?? []).some((entry) => entry.tool.name === 'mono_run_aeo_audit'),
    null,
    { timeout: 90_000 },
  );

  const audit = await page.evaluate(() => {
    const entry = window.__nativeTools.find((item) => item.tool.name === 'mono_run_aeo_audit');
    return {
      name: entry.tool.name,
      required: entry.tool.inputSchema?.required,
      additionalProperties: entry.tool.inputSchema?.additionalProperties,
      annotations: entry.tool.annotations,
      hasSignal: entry.options?.signal instanceof AbortSignal,
    };
  });

  assert.equal(audit.name, 'mono_run_aeo_audit');
  assert.deepEqual(audit.required, ['url']);
  assert.equal(audit.additionalProperties, false);
  assert.equal(audit.annotations.readOnlyHint, true);
  assert.ok(audit.hasSignal, 'native registration is lifecycle-managed');

  // Аудит не запускаем: это реальный скан чужого сайта и, возможно, вызов LLM.
  // Путь execute покрыт детерминированным e2e с заглушкой.

  // 2. Инструмент брони в vanilla-виджете на демо Dental House: реальный
  //    /api/widget/config, реальный /api/widget/prepare, реальный canvas.
  await page.goto(`${base}/demo/dental-house/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window.__nativeTools ?? []).some((entry) => entry.tool.name === 'mono_prepare_booking'),
    null,
    { timeout: 90_000 },
  );

  const toolText = await page.evaluate(async () => {
    const entry = window.__nativeTools.find((item) => item.tool.name === 'mono_prepare_booking');
    return entry.tool.execute(
      { service: 'Professional cleaning' },
      { signal: new AbortController().signal },
    );
  });

  const output = JSON.parse(toolText);
  assert.equal(output.ok, true, 'prepare reports success');
  assert.equal(output.panel, 'opened', 'prepare opens the panel');
  assert.ok(Array.isArray(output.days) && output.days.length > 0, 'real availability is returned');
  assert.ok(!('appointment' in output) && !('reference' in output), 'prepare never books');

  // Видимый эффект: панель в виджете нарисована.
  await page.locator('[data-mono-widget]').first().waitFor({ state: 'attached', timeout: 15_000 });
  assert.ok(
    await page.locator('[data-mono-widget]').first().isVisible(),
    'widget is visible after the native tool call',
  );

  assert.deepEqual(
    pageErrors.filter((text) => !text.includes('favicon')),
    [],
    'no uncaught page errors',
  );

  console.log(
    `ok   webmcp native (chrome ${browser.version()}): both tools registered and the booking tool opened the panel`,
  );
} catch (error) {
  if (error instanceof SkipError) {
    console.log(`SKIP webmcp native: ${error.message}`);
  } else {
    console.error('\nFAIL webmcp native:', error instanceof Error ? error.message : error);
    console.error('\n--- next dev output (tail) ---');
    console.error(serverLog.join('').split('\n').slice(-30).join('\n'));
    process.exitCode = 1;
  }
} finally {
  await browser?.close().catch(() => {});
  server.kill();
}
