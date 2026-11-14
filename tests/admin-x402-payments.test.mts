// Журнал x402-платежей в админке: контракт «роут → клиент → панель».
//
// Тест статический, как admin-feature-log и admin-routes-guard: в Node нет ни
// DOM, ни Next, а проверить нужно именно швы, которые ломаются молча:
//   • роут забыл isAdminRequest и отдаёт журнал агентских платежей кому угодно;
//   • клиент не знает путь '/x402-payments' и блок висит в вечной загрузке;
//   • панель загрузила заказы, но не журнал (или наоборот) — блоки расходятся;
//   • из словаря выпал ключ одной из локалей, и EN показывает русскую строку;
//   • выручка в сводке считается по всем строкам, включая `failed`, где сумма —
//     объявленная цена, а не списание (миграция 126).
import { readFileSync } from 'node:fs';

import { ADMIN_OPS_EN, ADMIN_OPS_RU } from '../lib/admin-i18n-ops.ts';
import { ADMIN_X402_STATUSES } from '../lib/admin/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const CYRILLIC = /[\u0400-\u04FF]/;

/** Все ключи блока x402, которые обязаны быть в обеих локалях. */
const X402_KEYS = [
  'x402Heading',
  'x402Subtitle',
  'x402Empty',
  'x402EmptyHint',
  'x402Unavailable',
  'x402ThDate',
  'x402ThStatus',
  'x402ThAmount',
  'x402ThPayer',
  'x402ThTx',
  'x402PayerUnknown',
  'x402TxUnknown',
  'x402ErrorLabel',
  'x402CountLabel',
  'x402RevenueLabel',
  'x402FailedLabel',
  'x402Statuses',
] as const;

try {
  const route = read('app/api/admin/x402-payments/route.ts');
  const store = read('lib/admin/x402-payments.ts');
  const client = read('lib/admin/client.ts');
  const panel = read('components/admin/payments-panel.tsx');
  const types = read('lib/admin/types.ts');
  const ru = ADMIN_OPS_RU.payments;
  const en = ADMIN_OPS_EN.payments;

  /* ------------------------------- роут -------------------------------- */

  check('роут x402 существует и отвечает на POST', route.includes('export async function POST'));
  check(
    'guard стоит до чтения журнала',
    route.indexOf('isAdminRequest') !== -1 &&
      route.indexOf('isAdminRequest') < route.indexOf('listX402Payments'),
  );
  check(
    'роут валидирует период и статус',
    route.includes("from 'zod'") &&
      route.includes('days:') &&
      route.includes('status: z.enum(ADMIN_X402_STATUSES)'),
  );
  check(
    'роут отдаёт ответ без кэша',
    route.includes('no-store') && route.includes('cache-control'),
  );
  check(
    'MISSING_TABLE — 503, остальное — 500',
    route.includes("error.code === 'MISSING_TABLE' ? 503 : 500") &&
      route.includes('Не удалось прочитать журнал x402'),
  );
  check(
    'guard первым делом, до разбора тела',
    route.indexOf('isAdminRequest') < route.indexOf('request.json()'),
  );
  check(
    'сырые ошибки Supabase не уходят в ответ',
    !route.includes('error.stack') && route.includes('Не удалось прочитать журнал x402'),
  );

  /* ------------------------------- стор --------------------------------- */

  check('стор читает таблицу x402_payments', store.includes(".from('x402_payments')"));
  check(
    'стор берёт ровно колонки журнала',
    ['service_id', 'tx_hash', 'error_reason', 'created_at'].every((column) => store.includes(column)),
  );
  check(
    'свежие платежи сверху',
    store.includes(".order('created_at', { ascending: false })"),
  );
  check(
    'без Supabase — available: false, а не исключение',
    store.includes('serviceClient()') &&
      store.includes('available: false') &&
      store.includes('available: true'),
  );
  check(
    'таблицы нет — MISSING_TABLE с миграцией 126',
    store.includes("'42P01'") &&
      store.includes("'MISSING_TABLE'") &&
      store.includes('126_x402_payments.sql'),
  );
  check(
    'лимит: 100 по умолчанию, кэп 500',
    store.includes('DEFAULT_LIMIT = 100') && store.includes('MAX_LIMIT = 500'),
  );
  check(
    'выручка считается только по success',
    store.includes("payment.status === 'success'") && store.includes('revenueUsd'),
  );
  check(
    'payers — уникальные плательщики успешных',
    store.includes('new Set<string>()') && store.includes('payers.size'),
  );

  /* ------------------------------ клиент ------------------------------- */

  check(
    'клиент экспортирует fetchAdminX402Payments',
    client.includes('export async function fetchAdminX402Payments'),
  );
  check('клиент ходит на /x402-payments', client.includes("'/x402-payments'"));
  check(
    'клиент честно отдаёт offline отдельным флагом',
    client.includes('AdminX402PaymentsResult') && client.includes('unavailable: true'),
  );

  /* ------------------------------ типы --------------------------------- */

  check(
    'статусы x402 закрыты списком',
    types.includes("ADMIN_X402_STATUSES = ['success', 'failed'] as const") &&
      (ADMIN_X402_STATUSES as readonly string[]).join(',') === 'success,failed',
  );
  check('AdminX402PaymentRow экспортируется', types.includes('export interface AdminX402PaymentRow'));
  check(
    'AdminX402PaymentsSummary экспортируется',
    types.includes('export interface AdminX402PaymentsSummary'),
  );

  /* ------------------------------ панель ------------------------------- */

  check('панель загружает журнал через клиент', panel.includes('fetchAdminX402Payments'));
  check(
    'заказы и журнал грузятся одним проходом',
    panel.includes('Promise.all') &&
      panel.indexOf('fetchAdminOrders') !== -1 &&
      panel.indexOf('fetchAdminX402Payments(') !== -1,
  );
  check(
    'устаревший ответ отбрасывается до записи состояния',
    panel.indexOf('requestRef.current !== requestId') !== -1 &&
      panel.indexOf('requestRef.current !== requestId') < panel.indexOf('setX402('),
  );
  check(
    'панель рендерит заголовок журнала',
    panel.includes('payments.x402Heading') && panel.includes('aria-labelledby="admin-heading-x402"'),
  );
  check('пустое состояние журнала есть', panel.includes('payments.x402Empty'));
  check('состояние «журнал недоступен» есть', panel.includes('payments.x402Unavailable'));
  check(
    'tx ведёт на BaseScan в новой вкладке',
    panel.includes('basescan.org/tx/') &&
      panel.includes('target="_blank"') &&
      panel.includes('rel="noopener noreferrer"'),
  );
  check(
    'сумма в USDC с двумя знаками',
    panel.includes('usdcLabel') && panel.includes('x402RevenueLabel'),
  );
  check(
    'мобильная версия — карточки, не таблица',
    panel.includes('hidden overflow-x-auto sm:block') && panel.includes('divide-agentos-line sm:hidden'),
  );
  check(
    'блок заказов не тронут',
    panel.includes('admin-heading-payments') && panel.includes('fetchAdminOrders'),
  );
  check(
    'декоративные точки скрыты от скринридера',
    panel.includes('X402_STATUS_TONE') && panel.includes('aria-hidden="true"'),
  );

  /* ------------------------------ словарь ------------------------------ */

  check(
    'обе локали знают все ключи x402',
    X402_KEYS.every((key) => key in ru && key in en),
    X402_KEYS.filter((key) => !(key in ru) || !(key in en)).join(','),
  );
  check(
    'статусы x402 переведены в обеих локалях',
    ADMIN_X402_STATUSES.every(
      (status) => Boolean(ru.x402Statuses[status] && en.x402Statuses[status]),
    ),
  );
  check(
    'RU и EN — разные тексты, а не копии',
    (X402_KEYS as readonly string[])
      .filter((key) => key !== 'x402Statuses')
      .every((key) => {
        const a = (ru as unknown as Record<string, unknown>)[key];
        const b = (en as unknown as Record<string, unknown>)[key];
        return typeof a === 'function' || typeof b === 'function' ? true : a !== b;
      }),
  );
  check(
    'в английском блоке нет кириллицы',
    !CYRILLIC.test(
      JSON.stringify({ ...en, x402CountLabel: en.x402CountLabel(1), x402RevenueLabel: en.x402RevenueLabel('$1.00'), x402FailedLabel: en.x402FailedLabel(0) }),
    ),
  );
  check(
    'функции-подписи подставляют число и сумму',
    ru.x402CountLabel(3).includes('3') &&
      en.x402CountLabel(3).includes('3') &&
      ru.x402RevenueLabel('$1.00').includes('$1.00') &&
      en.x402RevenueLabel('$1.00').includes('$1.00'),
  );
  check(
    'в подписях нет эмодзи',
    !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(JSON.stringify([ru, en])),
  );

  /* -------------------------------- гейт -------------------------------- */

  const guard = read('tests/admin-routes-guard.test.mts');
  check(
    'guard-тест админки подхватит новый роут автоматически',
    guard.includes('listRouteFiles') && guard.includes('readdirSync'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
