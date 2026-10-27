/**
 * Локальный E2E интеграции Confirmo БЕЗ реальных ключей провайдера.
 *
 * Что проверяется на живом `next dev` + mock-хосте Confirmo:
 *   1) фейл-клоуз: без CONFIRMO_API_KEY create → 503, без
 *      CONFIRMO_WEBHOOK_SECRET callback → 503;
 *   2) create: сессия обязательна (401 без токена), счёт выставляется, в mock
 *      уходит корректное тело (USD, числовая сумма, USDT, reference), клиенту
 *      возвращается hosted-checkout URL провайдера;
 *   3) callback: подписанный вебхук `paid` активирует тариф и пишет ровно один
 *      платёж; повтор идемпотентен; битая подпись → 401 и без изменений;
 *   4) перманентные сбои (тело без id, чужой reference, GET 404, недоплата)
 *      отвечают 2xx и не активируют тариф; транзиентный GET 500 → 503.
 *
 * Все хранилища уводятся в временный каталог (MONO_*_STORE), Supabase и
 * Telegram выключены пустыми переменными, так что реальные данные не
 * затрагиваются. Скрипт сам поднимает и убивает mock и два dev-сервера
 * (с ключами и без них) и чистит temp-каталог.
 *
 * Запуск: npx tsx tests/confirmo-e2e.mts
 * В `npm test` не входит: нужен dev-сервер и свободный порт.
 * Требуется свободный порт; на Windows процессы убиваются через taskkill /T.
 */

import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { AddressInfo } from 'node:net';

const ROOT = process.cwd();
const TEST_KEY = 'test-key';
const TEST_SECRET = 'test-secret';
const MOCK_INVOICE_ID = 'invTEST123';
const INVOICE_URL = `https://confirmo.net/public/invoice/${MOCK_INVOICE_ID}`;
const PAID_SINCE = '2026-10-27T10:00:00.000Z';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const must = (name: string, ok: boolean, extra = '') => {
  check(name, ok, extra);
  if (!ok) throw new Error(`critical check failed: ${name}`);
};

const sign = (body: string) => createHash('sha256').update(`${body}${TEST_SECRET}`, 'utf8').digest('hex');

if (!existsSync(join(ROOT, 'scripts', 'build-static.mjs'))) {
  console.error(`Запускайте из корня репозитория mono (cwd=${ROOT})`);
  process.exit(1);
}

const requireFromRepo = createRequire(join(ROOT, 'package.json'));
const nextCli = join(dirname(requireFromRepo.resolve('next/package.json')), 'dist', 'bin', 'next');

/* -------------------------------------------------------------------------- */
/* Mock Confirmo                                                              */
/* -------------------------------------------------------------------------- */

interface MockState {
  createCount: number;
  createBody: string;
  createHeaders: IncomingMessage['headers'];
  createAuthOk: boolean;
  /** Что вернуть на GET /api/v3/invoices/:id. */
  getMode: 'paid' | 'not-found' | 'error';
  get: {
    id: string;
    reference: string;
    merchantAmount: { amount: number | null; currency: string };
    settlementAmount: { amount: number | null; currency: string };
  };
}

const mock: MockState = {
  createCount: 0,
  createBody: '',
  createHeaders: {},
  createAuthOk: false,
  getMode: 'paid',
  get: {
    id: MOCK_INVOICE_ID,
    reference: '',
    merchantAmount: { amount: 49, currency: 'USD' },
    settlementAmount: { amount: 49, currency: 'USDT' },
  },
};

const mockServer = createServer((request: IncomingMessage, response: ServerResponse) => {
  let raw = '';
  request.setEncoding('utf8');
  request.on('data', (chunk: string) => {
    raw += chunk;
  });
  request.on('end', () => {
    const send = (status: number, payload: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json', connection: 'close' });
      response.end(JSON.stringify(payload));
    };

    if (request.method === 'POST' && request.url === '/api/v3/invoices') {
      mock.createCount += 1;
      mock.createBody = raw;
      mock.createHeaders = request.headers;
      mock.createAuthOk = request.headers.authorization === `Bearer ${TEST_KEY}`;
      if (!mock.createAuthOk) {
        send(401, { errors: ['unauthorized'] });
        return;
      }

      let parsed: { reference?: unknown } = {};
      try {
        parsed = JSON.parse(raw) as { reference?: unknown };
      } catch {
        parsed = {};
      }
      mock.get.reference = typeof parsed.reference === 'string' ? parsed.reference : '';
      send(201, {
        id: MOCK_INVOICE_ID,
        url: INVOICE_URL,
        status: 'prepared',
        reference: mock.get.reference,
      });
      return;
    }

    if (request.method === 'GET' && request.url?.startsWith('/api/v3/invoices/')) {
      if (request.headers.authorization !== `Bearer ${TEST_KEY}`) {
        send(401, { errors: ['unauthorized'] });
        return;
      }
      if (mock.getMode === 'not-found') {
        send(404, { errors: ['invoice not found'] });
        return;
      }
      if (mock.getMode === 'error') {
        send(500, { errors: ['upstream unavailable'] });
        return;
      }
      send(200, {
        id: mock.get.id,
        status: 'paid',
        url: `https://confirmo.net/public/invoice/${mock.get.id}`,
        reference: mock.get.reference,
        paid: true,
        paidSince: PAID_SINCE,
        merchantAmount: mock.get.merchantAmount,
        settlementAmount: mock.get.settlementAmount,
      });
      return;
    }

    send(404, { errors: ['not found'] });
  });
});

/* -------------------------------------------------------------------------- */
/* Dev-сервер                                                                 */
/* -------------------------------------------------------------------------- */

interface Dev {
  port: number;
  process: ChildProcess;
  logs: string[];
}

const running: Dev[] = [];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

function tailOf(dev: Dev, lines = 40): string {
  return dev.logs.slice(-lines).join('').slice(-8000);
}

async function startDev(overrides: Record<string, string>): Promise<Dev> {
  const port = await freePort();
  const child = spawn(process.execPath, [nextCli, 'dev', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      // Никакого реального Supabase: пустые строки уже присутствуют, поэтому
      // Next не перезапишет их значениями из .env.local.
      SUPABASE_URL: '',
      SUPABASE_SERVICE_KEY: '',
      // Все файловые сторы — во временный каталог, чтобы не писать в data/.
      MONO_ACCOUNT_STORE: join(tmpDir, 'accounts.json'),
      MONO_PAYMENTS_STORE: join(tmpDir, 'payments.json'),
      MONO_ADMIN_ACTIONS_STORE: join(tmpDir, 'admin-actions.json'),
      MONO_PARTNERS_STORE: join(tmpDir, 'partners.json'),
      // Telegram выключен: уведомления админу не должны уходить в реальный чат.
      TELEGRAM_BOT_TOKEN: '',
      TELEGRAM_CHAT_ID: '',
      CONFIRMO_SETTLEMENT_CURRENCY: 'USDT',
      NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}`,
      ...overrides,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const dev: Dev = { port, process: child, logs: [] };
  const collect = (chunk: Buffer | string) => {
    dev.logs.push(String(chunk));
    if (dev.logs.length > 400) dev.logs.splice(0, dev.logs.length - 400);
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  running.push(dev);

  const deadline = Date.now() + 240_000;
  let lastError = '';
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`next dev завершился до готовности (code ${child.exitCode}):\n${tailOf(dev)}`);
    }
    try {
      // GET на POST-only роут: 405 значит «роут скомпилирован», приложение живо.
      const response = await fetch(`http://127.0.0.1:${port}/api/account/register`, {
        method: 'GET',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 405) return dev;
      lastError = `GET /api/account/register -> ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(750);
  }

  throw new Error(`next dev не поднялся за 240 с (${lastError}):\n${tailOf(dev)}`);
}

async function stopDev(dev: Dev): Promise<void> {
  const child = dev.process;
  if (child.exitCode !== null || child.signalCode !== null) return;

  if (process.platform === 'win32' && child.pid) {
    try {
      // /T — вместе с дочерними процессами Next, иначе они держат порт и .next.
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      child.kill('SIGKILL');
    }
  } else {
    child.kill('SIGKILL');
  }

  await Promise.race([once(child, 'exit').catch(() => undefined), delay(15_000)]);
}

async function stopAll(): Promise<void> {
  while (running.length > 0) {
    const dev = running.pop();
    if (dev) await stopDev(dev);
  }
}

/* -------------------------------------------------------------------------- */
/* HTTP-хелперы                                                               */
/* -------------------------------------------------------------------------- */

interface ApiResult {
  status: number;
  json: Record<string, any> | null;
  text: string;
  headers: Headers;
}

async function api(port: number, path: string, init: RequestInit = {}): Promise<ApiResult> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...init,
    signal: AbortSignal.timeout(90_000),
  });
  const text = await response.text();
  let json: Record<string, any> | null = null;
  try {
    json = JSON.parse(text) as Record<string, any>;
  } catch {
    json = null;
  }
  return { status: response.status, json, text, headers: response.headers };
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const jsonHeaders = { 'content-type': 'application/json' };

function readPayments(): Record<string, any>[] {
  const path = join(tmpDir, 'payments.json');
  if (!existsSync(path)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return Array.isArray(parsed) ? (parsed as Record<string, any>[]) : [];
  } catch {
    return [];
  }
}

const tmpDir = mkdtempSync(join(tmpdir(), 'mono-confirmo-e2e-'));

/* -------------------------------------------------------------------------- */
/* Сценарий                                                                   */
/* -------------------------------------------------------------------------- */

async function main(): Promise<void> {
  await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockPort = (mockServer.address() as AddressInfo).port;
  const mockBase = `http://127.0.0.1:${mockPort}`;

  /* 1. Фейл-клоуз: интеграция не настроена ------------------------------- */
  console.log('\n# phase 1: unconfigured gateway');
  const unconfigured = await startDev({
    CONFIRMO_API_KEY: '',
    CONFIRMO_WEBHOOK_SECRET: '',
    CONFIRMO_API_BASE_URL: mockBase,
  });

  const regA = await api(unconfigured.port, '/api/account/register', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ email: `qa-unconfigured-${Date.now()}@example.test`, password: 'qa-password-1', clinicName: 'QA Unconfigured' }),
  });
  must('phase1: register works on dev server', regA.status === 201 && Boolean(regA.json?.token), `status ${regA.status}`);
  const tokenA = String(regA.json?.token);

  const createNoKey = await api(unconfigured.port, '/api/payments/confirmo/create', {
    method: 'POST',
    headers: { ...jsonHeaders, ...bearer(tokenA) },
    body: JSON.stringify({ planId: 'start' }),
  });
  check(
    'phase1: create without CONFIRMO_API_KEY -> 503 NOT_CONFIGURED (fail-closed)',
    createNoKey.status === 503 && createNoKey.json?.code === 'NOT_CONFIGURED',
    `status ${createNoKey.status} ${createNoKey.text.slice(0, 120)}`,
  );

  const callbackNoSecret = await api(unconfigured.port, '/api/payments/confirmo/callback/', {
    method: 'POST',
    headers: { ...jsonHeaders, 'bp-signature': 'a'.repeat(64) },
    body: JSON.stringify({ id: MOCK_INVOICE_ID, status: 'paid' }),
  });
  check(
    'phase1: callback without CONFIRMO_WEBHOOK_SECRET -> 503 NOT_CONFIGURED (fail-closed)',
    callbackNoSecret.status === 503 && callbackNoSecret.json?.code === 'NOT_CONFIGURED',
    `status ${callbackNoSecret.status} ${callbackNoSecret.text.slice(0, 120)}`,
  );
  check('phase1: no payment written while unconfigured', readPayments().length === 0, `rows ${readPayments().length}`);

  await stopAll();

  /* 2. Настроенный шлюз: create + callback ------------------------------- */
  console.log('\n# phase 2: configured gateway (mock Confirmo)');
  const dev = await startDev({
    CONFIRMO_API_KEY: TEST_KEY,
    CONFIRMO_WEBHOOK_SECRET: TEST_SECRET,
    CONFIRMO_API_BASE_URL: mockBase,
  });
  const site = `http://127.0.0.1:${dev.port}`;

  const register = (label: string) =>
    api(dev.port, '/api/account/register', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        email: `qa-confirmo-${label}-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.test`,
        password: 'qa-password-1',
        clinicName: `QA ${label}`,
      }),
    });

  const regB = await register('payer');
  must('register fresh account', regB.status === 201 && Boolean(regB.json?.token), `status ${regB.status} ${regB.text.slice(0, 200)}`);
  const tokenB = String(regB.json?.token);
  const accountB = String(regB.json?.account?.id);

  // create без сессии
  const noSession = await api(dev.port, '/api/payments/confirmo/create', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ planId: 'start' }),
  });
  check('create without session -> 401', noSession.status === 401, `status ${noSession.status}`);

  const garbageSession = await api(dev.port, '/api/payments/confirmo/create', {
    method: 'POST',
    headers: { ...jsonHeaders, ...bearer('deadbeef') },
    body: JSON.stringify({ planId: 'start' }),
  });
  check('create with unknown session -> 401', garbageSession.status === 401, `status ${garbageSession.status}`);

  const unknownPlan = await api(dev.port, '/api/payments/confirmo/create', {
    method: 'POST',
    headers: { ...jsonHeaders, ...bearer(tokenB) },
    body: JSON.stringify({ planId: 'free' }),
  });
  check('create with planId=free -> 400', unknownPlan.status === 400, `status ${unknownPlan.status}`);

  const invalidJson = await api(dev.port, '/api/payments/confirmo/create', {
    method: 'POST',
    headers: { ...jsonHeaders, ...bearer(tokenB) },
    body: 'not json at all',
  });
  check('create with malformed JSON body -> 400', invalidJson.status === 400, `status ${invalidJson.status}`);

  // create со сессией
  const create = await api(dev.port, '/api/payments/confirmo/create', {
    method: 'POST',
    headers: { ...jsonHeaders, ...bearer(tokenB) },
    body: JSON.stringify({ planId: 'start' }),
  });
  must('create invoice -> 200', create.status === 200 && create.json?.ok === true, `status ${create.status} ${create.text.slice(0, 300)}`);
  check('create: invoiceUrl is the mock hosted-checkout URL', create.json?.invoiceUrl === INVOICE_URL, String(create.json?.invoiceUrl));
  check('create: invoiceId returned', create.json?.invoiceId === MOCK_INVOICE_ID, String(create.json?.invoiceId));
  check('create: plan/amount correct', create.json?.plan === 'start' && create.json?.amount === 49, `${create.json?.plan}/${create.json?.amount}`);
  // Контракт с кабинетом: currency — валюта ЗАЧИСЛЕНИЯ (settlement), а не валюта
  // счёта. Раньше роут отдавал plan.currency = 'USD'; расхождение с UI-типом
  // исправлено, тест держит поле в согласованном виде.
  check(
    'create: currency is the settlement asset (USDT/USDC)',
    create.json?.currency === 'USDT' || create.json?.currency === 'USDC',
    String(create.json?.currency),
  );
  check('create: cache-control no-store', String(create.headers.get('cache-control') || '').includes('no-store'), String(create.headers.get('cache-control')));
  check('create: API key never returned to the client', !create.text.includes(TEST_KEY));

  must('mock received exactly one invoice-create call', mock.createCount === 1, `count ${mock.createCount}`);
  check('mock: Bearer header equals the fake key', mock.createAuthOk);
  const sentBody = JSON.parse(mock.createBody || '{}') as Record<string, any>;
  check('mock body: invoice.currencyFrom === USD', sentBody.invoice?.currencyFrom === 'USD');
  check('mock body: invoice.amount is numeric 49', sentBody.invoice?.amount === 49 && typeof sentBody.invoice?.amount === 'number', String(sentBody.invoice?.amount));
  check('mock body: invoice.currencyTo left unset', sentBody.invoice?.currencyTo === undefined);
  check('mock body: settlement.currency in {USDT, USDC}', sentBody.settlement?.currency === 'USDT' || sentBody.settlement?.currency === 'USDC', String(sentBody.settlement?.currency));
  check(
    'mock body: reference starts with mono:<accountId>:start',
    typeof sentBody.reference === 'string' && sentBody.reference.startsWith(`mono:${accountB}:start`),
    String(sentBody.reference),
  );
  check(
    'mock body: notifyUrl points at the dev host callback with trailing slash',
    sentBody.notifyUrl === `${site}/api/payments/confirmo/callback/`,
    String(sentBody.notifyUrl),
  );
  check(
    'mock body: returnUrl points at dashboard with paid flag',
    sentBody.returnUrl === `${site}/dashboard/?paid=1`,
    String(sentBody.returnUrl),
  );
  check(
    'mock body: reference/notify/return fit the 512-char limit',
    [sentBody.reference, sentBody.notifyUrl, sentBody.returnUrl].every((value) => typeof value === 'string' && value.length <= 512),
  );
  check('mock body: API key not embedded in request body', !mock.createBody.includes(TEST_KEY));

  // подписанный вебхук paid
  const reference = String(sentBody.reference);
  const webhook = (body: string, signature?: string | null) =>
    api(dev.port, '/api/payments/confirmo/callback/', {
      method: 'POST',
      headers: {
        ...jsonHeaders,
        ...(signature === null ? {} : { 'bp-signature': signature ?? sign(body) }),
      },
      body,
    });

  const paidBody = JSON.stringify({
    id: MOCK_INVOICE_ID,
    status: 'paid',
    url: INVOICE_URL,
    reference,
    paid: true,
    paidSince: PAID_SINCE,
    merchantAmount: { amount: 49, currency: 'USD' },
    settlementAmount: { amount: 49, currency: 'USDT' },
  });

  const paid = await webhook(paidBody);
  must('callback paid -> 200', paid.status === 200 && paid.json?.ok === true, `status ${paid.status} ${paid.text.slice(0, 300)}`);

  const meAfterPay = await api(dev.port, '/api/account/me', { headers: bearer(tokenB) });
  check('account plan activated after payment', meAfterPay.json?.account?.plan === 'start', String(meAfterPay.json?.account?.plan));

  const paymentsAfterPay = readPayments();
  must('exactly one payment row written', paymentsAfterPay.length === 1, `rows ${paymentsAfterPay.length}`);
  const payment = paymentsAfterPay[0];
  check('payment: note is "Confirmo invoice <id>"', payment.note === `Confirmo invoice ${MOCK_INVOICE_ID}`, String(payment.note));
  check('payment: accountId/plan/amount correct', payment.accountId === accountB && payment.plan === 'start' && payment.amount === 49, `${payment.plan}/${payment.amount}`);
  check('payment: method crypto, createdBy confirmo, currency USD', payment.method === 'crypto' && payment.createdBy === 'confirmo' && payment.currency === 'USD', `${payment.method}/${payment.createdBy}/${payment.currency}`);
  check('payment: paidAt is YYYY-MM-DD', typeof payment.paidAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payment.paidAt), String(payment.paidAt));

  // Повтор того же уведомления: 200, но второго платежа нет.
  const replay = await webhook(paidBody);
  check('callback replay -> 200 duplicate', replay.status === 200 && replay.json?.duplicate === true, `status ${replay.status} ${replay.text.slice(0, 200)}`);
  check('callback replay did not write a second payment', readPayments().length === 1, `rows ${readPayments().length}`);

  // Битая и отсутствующая подпись: 401 и никаких изменений.
  const badSignature = await webhook(paidBody, 'f'.repeat(64));
  check('callback with wrong signature -> 401', badSignature.status === 401, `status ${badSignature.status}`);
  const noSignature = await webhook(paidBody, null);
  check('callback without signature -> 401', noSignature.status === 401, `status ${noSignature.status}`);
  const meAfterBad = await api(dev.port, '/api/account/me', { headers: bearer(tokenB) });
  check('account unchanged after unsigned callbacks', meAfterBad.json?.account?.plan === 'start' && readPayments().length === 1, String(meAfterBad.json?.account?.plan));

  // Перманентные сбои: 2xx и без активации (политика retry провайдера).
  const malformed = await webhook('{not valid json');
  check('callback malformed JSON with valid signature -> 200 ignored (2xx stops retries)', malformed.status === 200 && malformed.json?.ignored === true, `status ${malformed.status} ${malformed.text.slice(0, 120)}`);

  const noIdBody = JSON.stringify({ status: 'paid', reference: 'whatever' });
  const noId = await webhook(noIdBody);
  check('callback without invoice id -> 200 ignored', noId.status === 200 && noId.json?.ignored === true, `status ${noId.status}`);

  const notPaidBody = JSON.stringify({ id: MOCK_INVOICE_ID, status: 'pending', reference });
  const notPaid = await webhook(notPaidBody);
  check('callback with non-paid status -> 200 ignored', notPaid.status === 200 && notPaid.json?.ignored === true, `status ${notPaid.status}`);

  // Oversized body: 413 ещё до проверки подписи.
  const oversized = await webhook(JSON.stringify({ id: MOCK_INVOICE_ID, status: 'paid', pad: 'x'.repeat(70 * 1024) }));
  check('callback with >64KB body -> 413', oversized.status === 413, `status ${oversized.status}`);

  // Чужой reference: платим за несуществующий аккаунт.
  const regC = await register('alien');
  must('register second account for alien-reference check', regC.status === 201, `status ${regC.status}`);
  const accountC = String(regC.json?.account?.id);
  const tokenC = String(regC.json?.token);

  mock.get.reference = `mono:${randomUUID()}:start:v1`;
  mock.get.id = 'invALIEN';
  const alien = await webhook(JSON.stringify({ id: 'invALIEN', status: 'paid', reference: mock.get.reference }));
  check('callback with reference to unknown account -> 200 ignored', alien.status === 200 && alien.json?.ignored === true, `status ${alien.status} ${alien.text.slice(0, 120)}`);

  // GET-перепроверка: 404 — перманентно (2xx), 500 — транзиентно (503).
  mock.getMode = 'not-found';
  mock.get.id = 'inv404';
  const get404 = await webhook(JSON.stringify({ id: 'inv404', status: 'paid', reference }));
  check('callback when provider GET returns 404 -> 200 ignored (permanent)', get404.status === 200 && get404.json?.ignored === true, `status ${get404.status} ${get404.text.slice(0, 120)}`);

  mock.getMode = 'error';
  mock.get.id = 'inv500';
  const get500 = await webhook(JSON.stringify({ id: 'inv500', status: 'paid', reference }));
  check('callback when provider GET returns 500 -> 503 (transient, provider retries)', get500.status === 503, `status ${get500.status} ${get500.text.slice(0, 120)}`);
  mock.getMode = 'paid';

  // Недоплата: тариф не активируется, 2xx manual.
  mock.get.id = 'invUNDERPAY';
  mock.get.reference = `mono:${accountC}:growth:v1`;
  mock.get.merchantAmount = { amount: 10, currency: 'USD' };
  mock.get.settlementAmount = { amount: 10, currency: 'USDT' };
  const underpay = await webhook(JSON.stringify({ id: 'invUNDERPAY', status: 'paid', reference: mock.get.reference }));
  check('underpaid invoice -> 200 manual, plan NOT activated', underpay.status === 200 && underpay.json?.manual === true, `status ${underpay.status} ${underpay.text.slice(0, 120)}`);
  const meUnderpay = await api(dev.port, '/api/account/me', { headers: bearer(tokenC) });
  check('account C still free after underpayment', meUnderpay.json?.account?.plan === 'free', String(meUnderpay.json?.account?.plan));
  check('no extra payment rows written by failure paths', readPayments().length === 1, `rows ${readPayments().length}`);

  // Telegram выключен: в логах dev-сервера не должно быть попыток постить в API.
  check('no Telegram send attempted with empty TELEGRAM_* variables', !dev.logs.join('').includes('api.telegram.org'));

  // Временное хранилище не должно оказаться в репозитории.
  check('stores kept outside the repo', tmpDir.toLowerCase().startsWith(tmpdir().toLowerCase()));
}

let fatal: unknown = null;
try {
  await main();
} catch (error) {
  fatal = error;
  console.error('\nE2E aborted:', error instanceof Error ? error.message : error);
} finally {
  await stopAll().catch(() => undefined);
  await new Promise<void>((resolve) => {
    mockServer.closeAllConnections();
    mockServer.close(() => resolve());
  });
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fatal) console.error('See the abort reason above.');
process.exitCode = fail > 0 || fatal ? 1 : 0;
