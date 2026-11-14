/**
 * Журнал x402-платежей (таблица `x402_payments`, миграция 126).
 *
 * Зачем модуль. `withX402` из `@x402/next` делает verify → handler → settle и
 * сам отдаёт `PAYMENT-RESPONSE`; из тела обработчика момент settle не виден.
 * Поэтому единственный честный источник факта оплаты — заголовок финального
 * ответа, а не наши догадки:
 *   • 2xx + `PAYMENT-RESPONSE` c `success: true` → деньги списаны;
 *   • 2xx/402 + `PAYMENT-RESPONSE` c `success: false` → settle не прошёл;
 *   • 4xx/5xx без заголовка, но с `PAYMENT-SIGNATURE` в запросе → SDK отменил
 *     settlement (`reason: handler_failed`), денег нет.
 *
 * Правила, которые нельзя нарушать:
 *   1. Логирование никогда не влияет на ответ. Все ошибки — `console.warn`,
 *      функция не бросает и не меняет тело ответа.
 *   2. Без Supabase (локальная разработка, `SUPABASE_*` не заданы) модуль молча
 *      ничего не пишет: `serviceClient()` возвращает `null`, а не падает.
 *   3. Пишем и успех, и отказ: иначе не отличить «агенты не приходят» от
 *      «приходят и получают 502».
 *   4. В `amount` для `failed` лежит объявленная цена, а не списание. Выручку
 *      считать только по `status = 'success'`.
 */

import { serviceClient } from '@/lib/store/supabase';

import type { X402Settings } from './config';

/** Логический SKU платного сканера. Новые SKU появятся здесь же. */
export const X402_SERVICE_ID = 'aeo.audit.paid';

/** USDC — 6 знаков: `1000000` атомарных единиц = $1.00. */
const USDC_DECIMALS = 6;
const MAX_HEADER_CHARS = 8_000;

export type X402PaymentStatus = 'success' | 'failed';

export interface X402SettlementReceipt {
  success: boolean;
  transaction?: string;
  network?: string;
  payer?: string;
  /** Фактически сеттленная сумма в атомарных единицах (есть у `exact`/`upto`). */
  amount?: string;
  errorReason?: string;
}

/** Разбирает base64 `PAYMENT-RESPONSE`. `null` — заголовка нет или он битый. */
export function decodeSettlementReceipt(
  headerValue: string | null | undefined,
): X402SettlementReceipt | null {
  if (!headerValue) return null;
  const value = headerValue.trim();
  if (!value || value.length > MAX_HEADER_CHARS) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const record = parsed as Record<string, unknown>;
  if (typeof record.success !== 'boolean') return null;

  const str = (key: string): string | undefined => {
    const raw = record[key];
    return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
  };

  return {
    success: record.success,
    transaction: str('transaction'),
    network: str('network'),
    payer: str('payer'),
    amount: str('amount'),
    errorReason: str('errorReason') ?? str('errorMessage'),
  };
}

/** Атомарные единицы USDC → доллары. `null` — строку нельзя разобрать. */
export function atomicAmountToUsd(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const value = Number(raw) / 10 ** USDC_DECIMALS;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Объявленная цена из конфига («$1.00») → 1. */
function advertisedPrice(settings: X402Settings | null): number {
  if (!settings) return 0;
  const value = Number(settings.price.replace('$', ''));
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export interface X402PaymentLogRow {
  service_id: string;
  amount: number;
  asset: string;
  tx_hash: string | null;
  status: X402PaymentStatus;
  payer: string | null;
  error_reason: string | null;
}

/**
 * Что писать в журнал по паре «запрос → ответ». Чистая функция: сеть и БД не
 * трогает, поэтому её проверяют тесты без Supabase.
 *
 * `null` — платёж не был даже попыткой (например, отвалились по 429 до verify):
 * такой запрос в журнал не идёт, иначе `failed` перестанет значить «деньги».
 */
export function settlementLogRow(
  request: Request,
  response: Response,
  settings: X402Settings | null,
): X402PaymentLogRow | null {
  const receipt = decodeSettlementReceipt(
    response.headers.get('payment-response') ?? response.headers.get('x-payment-response'),
  );
  const attempted = Boolean(
    request.headers.get('payment-signature') ?? request.headers.get('x-payment'),
  );

  const base = {
    service_id: X402_SERVICE_ID,
    asset: 'USDC',
    amount: advertisedPrice(settings),
  };

  if (receipt) {
    return {
      ...base,
      amount: atomicAmountToUsd(receipt.amount) ?? base.amount,
      tx_hash: receipt.transaction || null,
      status: receipt.success ? 'success' : 'failed',
      payer: receipt.payer ?? null,
      error_reason: receipt.success ? null : (receipt.errorReason ?? 'settlement_failed'),
    };
  }

  /*
   * Заголовка нет. Два разных случая:
   *   • ответ ≥ 400 и подпись была → settle отменён, денег нет, это `failed`;
   *   • всё остальное (402 на discovery, 429 до verify, бесплатный GET) — не
   *     платёж, в журнал не пишем.
   */
  if (attempted && response.status >= 400) {
    return {
      ...base,
      tx_hash: null,
      status: 'failed',
      payer: null,
      error_reason: `handler_failed:${response.status}`,
    };
  }

  return null;
}

/**
 * Пишет строку в `x402_payments`. Никогда не бросает: оплаченный ответ важнее
 * строки журнала. Ошибку видно в логах процессора (`[x402/payments]`).
 */
export async function logX402Payment(
  request: Request,
  response: Response,
  settings: X402Settings | null,
): Promise<void> {
  try {
    const row = settlementLogRow(request, response, settings);
    if (!row) return;

    const client = serviceClient();
    if (!client) return;

    const { error } = await client.from('x402_payments').insert(row);
    if (error) {
      // Дубль tx (23505) — не ошибка: уникальный индекс держит журнал чистым.
      console.warn('[x402/payments] insert failed:', error.message, '| tx:', row.tx_hash);
    }
  } catch (error) {
    console.warn(
      '[x402/payments] log failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}
