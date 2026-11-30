/**
 * E2E: WebMCP-инструмент AEO-аудита на /ai-search.
 *
 * Зачем отдельный сценарий, если есть юнит-тесты контракта. Юниты проверяют
 * схему и маппинг, но не проверяют главное: что инструмент вообще регистрируется
 * в живом приложении, что `execute` доходит до модалки аудита и что регистрация
 * снимается при уходе со страницы. Это поведение React-хука и Next App Router,
 * а не нашего модуля.
 *
 * Почему заглушка, а не настоящий Chrome с флагом. WebMCP — origin trial:
 * `document.modelContext` нет ни в CI, ни в большинстве сборок Playwright, а
 * флаг #enable-webmcp-testing в управляемом браузере не гарантирован. Поэтому
 * мы подставляем минимальный `document.modelContext` через addInitScript —
 * ровно тот интерфейс, который читает хук (`registerTool(tool, { signal })`).
 * Тест получается детерминированным и не зависит от версии браузера и токена
 * origin trial. Настоящий агент проверяется вручную (см.
 * .arch-notes/2026-11-21-webmcp-preflight.md): Chrome + DevTools → Application →
 * WebMCP + Example extension.
 *
 * Сеть не ходит никуда: `POST /api/ai-search/audit/` перехвачен и отвечает
 * фикстурой. LLM и чужой сайт в тесте не участвуют.
 *
 * Запуск:
 *   npm run test:e2e:webmcp
 *   WEBMCP_E2E_HEADLESS=0 npm run test:e2e:webmcp   # смотреть глазами
 *
 * Требует браузер Playwright (`npx playwright install chromium`).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const HEADLESS = process.env.WEBMCP_E2E_HEADLESS !== '0';
const NEXT_BIN = join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

/** Свободный порт: дев-сервер не должен конфликтовать с запущенным вручную. */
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
      // Сервер ещё не слушает — ждём.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Next dev server did not start within ${timeoutMs} ms: ${url}`);
}

/** Фикстура ответа API: тот же контракт, что у настоящего скана. */
const auditPayload = {
  ok: true,
  version: '1.0.0',
  readable: true,
  score: 61,
  band: 'watch',
  categories: [],
  checks: [],
  topIssues: [
    { id: 'llms_txt', points: 8, severity: 'high' },
    { id: 'jsonld_sameas', points: 2, severity: 'medium' },
    { id: 'title', points: 4, severity: 'medium' },
  ],
  meta: { httpStatus: 200, jsRendered: false, truncated: false },
  checkedAt: '2026-11-21T10:00:00.000Z',
  url: { requested: 'https://example.com', final: 'https://example.com/' },
  access: 'guest',
};

const port = await freePort();
// `localhost`, а не 127.0.0.1: dev-сервер Next пускает только собственный origin,
// иначе браузер получает «Blocked cross-origin request to Next.js dev resource»
// на /_next/hmr, гидратация не завершается и инструмент не регистрируется.
const base = `http://localhost:${port}`;

const server = spawn(process.execPath, [NEXT_BIN, 'dev', '-p', String(port)], {
  cwd: ROOT,
  env: {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: '1',
    // Флаг включаем только на этот процесс: пилот не должен утекать в обычный dev.
    WEBMCP_ENABLED: 'true',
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

  browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext();

  // Заглушка WebMCP: тот же интерфейс, что у document.modelContext в Chrome.
  // Снимаем регистрацию по AbortSignal — хук рассчитывает именно на это.
  await context.addInitScript(() => {
    const tools = [];
    window.__webmcpTools = tools;
    window.__webmcpDocId = Math.random().toString(36).slice(2);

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

  // Диагностика падения: без неё «инструмент не зарегистрировался» не отличить
  // от упавшей гидратации, заблокированного чанка или отсутствующего флага.
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));

  // Регулярка, а не глоб: `*` в Playwright не пересекает `/`, и шаблон
  // `**/api/ai-search/audit*` не матчит URL со слэшем в конце (trailingSlash).
  await page.route(/\/api\/ai-search\/audit\//, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(auditPayload),
    }),
  );

  await page.goto(`${base}/ai-search/`, { waitUntil: 'domcontentloaded' });

  try {
    await page.waitForFunction(() => (window.__webmcpTools?.length ?? 0) > 0, null, {
      timeout: 60_000,
    });
  } catch (error) {
    const diagnostics = await page.evaluate(() => ({
      modelContext: typeof document.modelContext,
      tools: window.__webmcpTools?.length ?? null,
      hasDocId: typeof window.__webmcpDocId,
      bodyChars: document.body?.innerText?.length ?? 0,
      scripts: document.querySelectorAll('script[src]').length,
    }));
    console.error('diagnostics:', diagnostics);
    console.error('console errors:', consoleErrors.slice(-10));
    throw error;
  }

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

  assert.equal(registered.name, 'mono_run_aeo_audit', 'tool name');
  assert.ok(registered.description.length <= 500, 'description fits 500 chars');
  assert.deepEqual(registered.schema.required, ['url'], 'single required argument');
  assert.equal(registered.schema.additionalProperties, false, 'no free-form fields');
  assert.equal(registered.annotations.readOnlyHint, true, 'read-only hint');
  assert.equal(registered.annotations.untrustedContentHint, true, 'untrusted content hint');
  assert.ok(registered.hasSignal, 'registered with an AbortSignal (lifecycle-managed)');

  // Вызов инструмента так, как это сделал бы агент: execute(args, { signal }).
  const toolText = await page.evaluate(async () => {
    const [{ tool }] = window.__webmcpTools;
    const controller = new AbortController();
    const result = await tool.execute({ url: 'https://example.com' }, { signal: controller.signal });
    return result?.content?.[0]?.text ?? null;
  });

  assert.ok(toolText, 'execute returns a text content block');
  const output = JSON.parse(toolText);
  assert.equal(output.score, 61, 'score is passed through');
  assert.equal(output.url, 'https://example.com/', 'final url is reported');
  assert.ok(output.issues.length <= 3, 'at most three issues');
  assert.ok(!('checks' in output), 'paid checks layer never leaks into the tool output');
  assert.ok(toolText.length <= 1500, 'output fits the 1.5k budget');

  // Видимый эффект: вызов инструмента открывает модалку аудита на странице.
  // Селектор по Radix-состоянию: на странице есть и другие role="dialog"
  // (мобильное меню), поэтому «первый диалог» поймал бы скрытое меню.
  const dialog = page.locator('[role="dialog"][data-state="open"]').first();
  await dialog.waitFor({ state: 'visible', timeout: 30_000 });
  assert.ok(await dialog.isVisible(), 'audit modal is visible after the tool call');

  // Модалку закрыли: виджет вернулся в idle, поле очищено (reset в компоненте).
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden', timeout: 15_000 });

  // Человеческий путь: рефактор `runAudit` не должен сломать кнопку «Проверить
  // сайт» — это главный CTA страницы, и инструмент ходит ровно через него.
  await page.fill('#aeo-audit-url', 'example.com');
  await page.locator('form button[type="submit"]').first().click();
  await dialog.waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForFunction(() => document.body.innerText.includes('61'), null, {
    timeout: 30_000,
  });

  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden', timeout: 15_000 });
  assert.equal(
    await page.inputValue('#aeo-audit-url'),
    '',
    'closing the modal resets the field (same reset path as before the change)',
  );

  // Снятие при уходе со страницы: мягкая навигация, документ тот же.
  const docId = await page.evaluate(() => window.__webmcpDocId);
  await page.evaluate(() => {
    // Любая внутренняя ссылка приложения: next/link перехватывает клик и
    // перерисовывает дерево без перезагрузки документа.
    const link = document.querySelector('a[href^="/about"]');
    if (!link) throw new Error('no in-app link to /about in the document');
    link.click();
  });
  await page.waitForURL('**/about**', { timeout: 30_000 });
  await page.waitForFunction(() => (window.__webmcpTools?.length ?? 0) === 0, null, {
    timeout: 30_000,
  });

  const afterNavigation = await page.evaluate(() => ({
    docId: window.__webmcpDocId,
    tools: window.__webmcpTools?.length ?? 0,
  }));
  assert.equal(afterNavigation.docId, docId, 'navigation was client-side (same document)');
  assert.equal(afterNavigation.tools, 0, 'tool is unregistered after leaving the page');

  // Ни одного необработанного исключения: отмена и ретраи не должны оставлять
  // «unhandled rejection» в консоли страницы.
  const pageErrors = consoleErrors.filter((text) => text.startsWith('pageerror:'));
  assert.deepEqual(pageErrors, [], 'no uncaught page errors during the flow');

  console.log('ok   webmcp: tool registered, executed, visible and unregistered on navigation');
} catch (error) {
  console.error('\nFAIL webmcp e2e:', error instanceof Error ? error.message : error);
  console.error('\n--- next dev output (tail) ---');
  console.error(serverLog.join('').split('\n').slice(-40).join('\n'));
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  server.kill();
}
