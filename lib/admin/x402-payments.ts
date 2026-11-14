import { serviceClient } from '@/lib/store/supabase';

import {
  ADMIN_X402_STATUSES,
  type AdminX402PaymentRow,
  type AdminX402PaymentsSummary,
  type AdminX402Status,
} from './types';

/**
 * Чтение журнала x402-платежей (`x402_payments`, миграция 126) для админки.
 *
 * Зачем отдельный сторож. Платный AEO-аудит уже пишет строки в журнал
 * (`lib/x402/payments.ts`), но админ видел только заказы `orders`. Без чтения
 * журнала нельзя ни посчитать агентскую выручку, ни отличить «агенты не
 * приходят» от «приходят, но settle падает».
 *
 * Правила:
 *   1. Модуль только читает: пишет в журнал `lib/x402/payments.ts`, а не админка.
 *   2. Без Supabase (`serviceClient()` === null) — не исключение, а
 *      `available: false`: локальная разработка не должна показывать 500.
 *   3. Выручка — только `status = 'success'`. У `failed` в `amount` лежит
 *      объявленная цена, а не списание (см. комментарии миграции 126).
 *   4. Ошибки, готовые для UI, — `X402PaymentStoreError`; сырые детали Supabase
 *      в текст ответа не попадают.
 */

const MISSING_TABLE = /does not exist|schema cache|Could not find the table|42P01/i;

/** Кэп на выборку: один экран, а не архив. Тот же смысл, что у книги заказов. */
const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 100;

export class X402PaymentStoreError extends Error {
  readonly code: 'MISSING_TABLE' | 'READ_FAILED';

  constructor(message: string, code: 'MISSING_TABLE' | 'READ_FAILED' = 'MISSING_TABLE') {
    super(message);
    this.name = 'X402PaymentStoreError';
    this.code = code;
  }
}

/** Сырая строка `x402_payments` — ровно те колонки, которые читает админка. */
interface X402PaymentDbRow {
  id: number | string;
  service_id: string;
  amount: number | string | null;
  asset: string | null;
  tx_hash: string | null;
  status: string;
  payer: string | null;
  error_reason: string | null;
  created_at: string;
}

function isX402Status(value: unknown): value is AdminX402Status {
  return typeof value === 'string' && (ADMIN_X402_STATUSES as readonly string[]).includes(value);
}

/** USDC — 6 знаков: в БД `numeric(20,6)`, в UI показываем доллары. */
function usdc(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 1e6) / 1e6 : 0;
}

/**
 * Строка БД в DTO. Возвращает null, если статус не проходит CHECK-список:
 * одна битая запись не должна ронять журнал, но и притворяться валидной
 * (например, серой пилюлей с несуществующим исходом) она не должна.
 */
export function adminX402PaymentFromRow(row: X402PaymentDbRow): AdminX402PaymentRow | null {
  if (!isX402Status(row.status)) return null;

  const payer = typeof row.payer === 'string' && row.payer.trim() ? row.payer.trim() : null;

  return {
    id: String(row.id),
    serviceId: row.service_id,
    status: row.status,
    amount: usdc(row.amount),
    asset: row.asset?.trim() || 'USDC',
    txHash: row.tx_hash?.trim() || null,
    payer,
    errorReason: row.error_reason?.trim() || null,
    createdAt: row.created_at,
  };
}

/**
 * Итоги журнала по уже прочитанным строкам, а не отдельным SQL: чипы над
 * списком обязаны совпадать с тем, что под ними показано.
 *
 * `payers` — уникальные адреса только у `success` и в нижнем регистре: адреса
 * EVM регистрозависимы по форме записи, а плательщик один и тот же.
 */
export function summarizeX402Payments(
  payments: readonly AdminX402PaymentRow[],
): AdminX402PaymentsSummary {
  let successCount = 0;
  let failedCount = 0;
  let revenueUsd = 0;
  const payers = new Set<string>();

  for (const payment of payments) {
    if (payment.status === 'success') {
      successCount += 1;
      revenueUsd += payment.amount;
      if (payment.payer) payers.add(payment.payer.toLowerCase());
      continue;
    }
    failedCount += 1;
  }

  return {
    count: payments.length,
    successCount,
    failedCount,
    revenueUsd: Math.round(revenueUsd * 100) / 100,
    payers: payers.size,
  };
}

export interface AdminX402PaymentsQuery {
  /** За сколько последних дней (по `created_at`). 0/undefined — всё время. */
  days?: number;
  limit?: number;
  status?: AdminX402Status;
}

export interface AdminX402PaymentsResult {
  payments: AdminX402PaymentRow[];
  summary: AdminX402PaymentsSummary;
  /** false — Supabase не настроен (локальная разработка/статическая сборка). */
  available: boolean;
}

/** Нижняя граница периода: полный ISO, потому что `created_at` — timestamptz. */
function sinceIso(days: number | undefined): string | null {
  if (!days || !Number.isFinite(days) || days <= 0) return null;
  return new Date(Date.now() - Math.floor(days) * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Журнал x402 для админки. Новые сверху по `created_at` — единственной дате,
 * которая есть у любой строки (у `failed` `tx_hash` вообще отсутствует).
 */
export async function listX402Payments(
  query: AdminX402PaymentsQuery = {},
): Promise<AdminX402PaymentsResult> {
  const limit = Math.min(Math.max(Math.floor(query.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);

  const client = serviceClient();
  if (!client) {
    return { payments: [], summary: summarizeX402Payments([]), available: false };
  }

  let request = client
    .from('x402_payments')
    .select('id, service_id, amount, asset, tx_hash, status, payer, error_reason, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (query.status) request = request.eq('status', query.status);

  const since = sinceIso(query.days);
  if (since) request = request.gte('created_at', since);

  const { data, error } = await request;

  if (error) {
    console.error('[admin/x402-payments] read failed:', error.code ?? '', error.message);
    if (error.code === '42P01' || MISSING_TABLE.test(error.message)) {
      throw new X402PaymentStoreError(
        'Журнал x402 не создан: примените миграцию 126_x402_payments.sql',
        'MISSING_TABLE',
      );
    }
    throw new X402PaymentStoreError('Не удалось прочитать журнал x402', 'READ_FAILED');
  }

  const payments = ((data || []) as unknown as X402PaymentDbRow[])
    .map(adminX402PaymentFromRow)
    .filter((payment): payment is AdminX402PaymentRow => payment !== null);

  return { payments, summary: summarizeX402Payments(payments), available: true };
}
