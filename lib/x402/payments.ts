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
 *   2. Без Supabase (локальная разработка, `SUPABASE_*` не заданы) модуль не
 *      пишет в БД: `serviceClient()` возвращает `null`, а не падает. Это не
 *      отменяет Telegram-уведомление: локальная проверка оплаты не должна
 *      зависеть от базы.
 *   3. Пишем и успех, и отказ: иначе не отличить «агенты не приходят» от
 *      «приходят и получают 502».
 *   4. В `amount` для `failed` лежит объявленная цена, а не списание. Выручку
 *      считать только по `status = 'success'`.
 *   5. Telegram — best-effort и только после успешной записи. Клиент уже
 *      получил оплаченный ответ, поэтому сбой чата — лишь `console.warn`.
 *      Дубль `tx_hash` (23505) тоже без уведомления: ретрай одной транзакции
 *      иначе прислал бы второе сообщение об одной оплате.
 */

import { createHash, randomUUID } from 'node:crypto';

import { escapeHtml } from '@/lib/escape';
import { serviceClient } from '@/lib/store/supabase';
import { sendTelegram } from '@/lib/telegram';

import type { X402Settings } from './config';

/** Логический SKU платного сканера. Новые SKU появятся здесь же. */
export const X402_SERVICE_ID = 'aeo.audit.paid';

/** USDC — 6 знаков: `1000000` атомарных единиц = $1.00. */
const USDC_DECIMALS = 6;
const MAX_HEADER_CHARS = 8_000;

/**
 * Внутренний маркер ответа: 4xx/5xx вернул НАШ обработчик уже после verify.
 * Только такой ответ означает «платёж проверен, но settle отменён» и попадает
 * в журнал как `failed`. Без маркера 402 (невалидная подпись) и 429 до verify
 * — не попытки платежа: иначе любой анонимным заголовком писал бы строки.
 * Роут ставит маркер на ответы обработчика и удаляет его перед отдачей клиенту.
 */
export const X402_HANDLER_FAILED_HEADER = 'x-mono-handler-failed';

/**
 * Сколько ждём запись в журнал. Ответ уже оплачен, поэтому БД не имеет права
 * держать его дольше: тот же приём, что у общего лимитера (lib/rate-limit.ts).
 */
const INSERT_TIMEOUT_MS = 1_500;

export type X402PaymentStatus = 'success' | 'failed';

/** Класс отказа для Парето в админке. `null` у успеха. */
export type X402ErrorClass = 'verify' | 'handler' | 'settlement' | 'facilitator' | 'client';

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

/** Хост фасилитатора без пути: по нему админка отличает CDP от PayAI. */
function facilitatorHostOf(settings: X402Settings | null): string | null {
  if (!settings) return null;
  try {
    return new URL(settings.facilitatorUrl).host;
  } catch {
    return null;
  }
}

export interface X402PaymentLogRow {
  service_id: string;
  amount: number;
  asset: string;
  tx_hash: string | null;
  status: X402PaymentStatus;
  payer: string | null;
  error_reason: string | null;
  /** Поля 128; отсутствуют, если миграция ещё не применена. */
  bazaar_status?: X402BazaarStatus;
  facilitator_host?: string | null;
  network?: string | null;
  http_status?: number | null;
  latency_ms?: number | null;
  error_class?: X402ErrorClass | null;
  quoted_amount_usd?: number | null;
  request_id?: string | null;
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
    quoted_amount_usd: advertisedPrice(settings),
    facilitator_host: facilitatorHostOf(settings),
    http_status: response.status,
  };

  if (receipt) {
    return {
      ...base,
      amount: atomicAmountToUsd(receipt.amount) ?? base.amount,
      tx_hash: receipt.transaction || null,
      status: receipt.success ? 'success' : 'failed',
      payer: receipt.payer ?? null,
      error_reason: receipt.success ? null : (receipt.errorReason ?? 'settlement_failed'),
      // `settlement` — отказ фасилитатора на settle; `facilitator` отдельно,
      // когда текст явно про недоступность провайдера.
      error_class: receipt.success
        ? null
        : /unavailable|timeout|network|fetch/i.test(receipt.errorReason ?? '')
          ? 'facilitator'
          : 'settlement',
      network: receipt.network ?? settings?.network ?? null,
    };
  }

  /*
   * Заголовка нет. Пишем `failed` только когда 4xx/5xx вернул наш обработчик
   * (verify прошёл, SDK отменил settlement). 402 на невалидную/чужую подпись и
   * 429 до verify — не попытки платежа: иначе любой мусорный заголовок писал
   * бы в журнал «failed $1.00» (проверено на проде до фикса).
   */
  if (attempted && response.headers.get(X402_HANDLER_FAILED_HEADER) === '1') {
    return {
      ...base,
      tx_hash: null,
      status: 'failed',
      payer: null,
      error_reason: `handler_failed:${response.status}`,
      error_class: 'handler',
      network: settings?.network ?? null,
    };
  }

  return null;
}

/* --------------------------- Bazaar и уведомление -------------------------- */

/**
 * Заявлено ли Bazaar-расширение в платёжной подписи запроса.
 *
 * Почему только «заявлен», а не «проиндексирован»: Bazaar объявляется в
 * 402-челлендже, клиентский SDK эхом переносит extensions в PaymentPayload, и
 * подпись доказывает лишь намерение. Реальный результат индексации фасилитатор
 * клиенту не отдаёт: `encodePaymentResponseHeader` из `@x402/core` вырезает
 * `extensionResponses` из PAYMENT-RESPONSE. Врать «проиндексировано» нельзя,
 * поэтому статус честно ограничен двумя значениями.
 */
export type X402BazaarStatus = 'declared' | 'absent';

/** Значение заголовка платёжной подписи; `null` — заголовка нет или он огромный. */
function paymentSignatureHeader(request: Request): string | null {
  const raw = request.headers.get('payment-signature') ?? request.headers.get('x-payment');
  if (!raw) return null;
  const value = raw.trim();
  if (!value || value.length > MAX_HEADER_CHARS) return null;
  return value;
}

/**
 * Есть ли `extensions.bazaar` в base64-PaymentPayload. Кривой/битый заголовок —
 * это `absent`, а не исключение: подпись приходит от клиента, и журнал платежа
 * не должен падать из-за мусора в заголовке.
 */
export function bazaarStatusFromRequest(request: Request): X402BazaarStatus {
  const header = paymentSignatureHeader(request);
  if (!header) return 'absent';

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
  } catch {
    return 'absent';
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'absent';

  const extensions = (parsed as Record<string, unknown>).extensions;
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) {
    return 'absent';
  }

  // Достаточно факта присутствия: содержимое расширения уже провалидировал
  // фасилитатор, а нам для статуса нужно лишь «заявлено / не заявлено».
  const bazaar = (extensions as Record<string, unknown>).bazaar;
  return bazaar === undefined || bazaar === null ? 'absent' : 'declared';
}

/**
 * Текст уведомления в админский чат. Ровно одна строка — формат согласован с
 * владельцем продукта, поэтому без разметки и переносов.
 *
 * Сумма — `row.amount`, то есть фактически сеттленная сумма, а не объявленная
 * цена: при схеме `upto` они расходятся, и выручка должна видеть списание.
 * Значения из подписи экранируются: PAYMENT-RESPONSE приходит от клиента.
 */
export function telegramPaymentMessage(
  row: X402PaymentLogRow,
  bazaar: X402BazaarStatus,
): string {
  const amount = Number.isFinite(row.amount) ? row.amount.toFixed(2) : '0.00';
  const payer = escapeHtml(row.payer?.trim() || 'не указан');
  const tx = escapeHtml(row.tx_hash?.trim() || 'нет');
  const status = bazaar === 'declared' ? 'заявлен' : 'не заявлен';
  return `💰 Новый x402 платёж! Сумма: $${amount} USDC. Payer: ${payer}. Tx: ${tx}. Bazaar: ${status}.`;
}

export interface X402NotifyDeps {
  /** Только для тестов: без подмены тест пошёл бы в api.telegram.org. */
  send?: (text: string) => Promise<{ ok: boolean; error?: string }>;
}

/**
 * Best-effort уведомление студии об успешном платеже. Никогда не бросает:
 * оплаченный ответ уже отдан клиенту, и недоступность чата не должна его
 * отменять. `deps` существует только для тестов.
 */
export async function notifyX402Payment(
  row: X402PaymentLogRow,
  bazaar: X402BazaarStatus,
  deps: X402NotifyDeps = {},
): Promise<void> {
  try {
    const send = deps.send ?? sendTelegram;
    const result = await send(telegramPaymentMessage(row, bazaar));
    if (!result.ok) {
      console.warn('[x402/payments] telegram failed:', result.error);
    }
  } catch (error) {
    console.warn(
      '[x402/payments] telegram failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}

export interface X402PaymentLogDeps {
  /** Только для тестов: подмена записи, иначе тест дёрнул бы Supabase. */
  insert?: (
    row: X402PaymentLogRow,
  ) => Promise<{ error: { code?: string | null; message: string } | null }>;
  /** Только для тестов: подмена Telegram. */
  send?: X402NotifyDeps['send'];
}

/**
 * `true` — уведомление отправлять можно: строка записана или БД не настроена.
 * `false` — insert вернул ошибку (включая дубль 23505 по `tx_hash`): повторная
 * доставка не должна прислать второе сообщение об одной оплате.
 */
async function persistPaymentRow(
  row: X402PaymentLogRow,
  deps: X402PaymentLogDeps,
): Promise<boolean> {
  if (deps.insert) {
    const { error } = await deps.insert(row);
    if (error) {
      warnInsertFailure(row, error);
      return false;
    }
    return true;
  }

  const client = serviceClient();
  // Без Supabase журнал не ведётся, но уведомление всё равно нужно: это явно
  // локальная разработка, а не сбой записи.
  if (!client) return true;

  /*
   * `abortSignal` обязателен: Supabase-js не ставит таймаут на запрос сам, и
   * подвисший PostgREST держал бы оплаченный ответ (см. route.ts). 1.5 с —
   * как у общего лимитера: быстрый отказ лучше зависшего ответа.
   */
  const { error } = await client
    .from('x402_payments')
    .insert(row)
    .abortSignal(AbortSignal.timeout(INSERT_TIMEOUT_MS));
  if (!error) return true;

  /*
   * Миграция 128 может быть ещё не применена. Это не повод терять деньги в
   * журнале: пишем legacy-подмножество колонок 126 и предупреждаем. После
   * применения 128 новые поля начнут заполняться сами.
   */
  if (isMissingColumn(error)) {
    const legacy = await client
      .from('x402_payments')
      .insert(legacyPaymentRow(row))
      .abortSignal(AbortSignal.timeout(INSERT_TIMEOUT_MS));
    if (!legacy.error) {
      console.warn('[x402/payments] 128 columns missing; legacy row written');
      return true;
    }
    warnInsertFailure(row, legacy.error);
    return false;
  }

  warnInsertFailure(row, error);
  return false;
}

/** Колонки 126: работают и до 128, поэтому запись не теряется. */
function legacyPaymentRow(row: X402PaymentLogRow): X402PaymentLogRow {
  return {
    service_id: row.service_id,
    amount: row.amount,
    asset: row.asset,
    tx_hash: row.tx_hash,
    status: row.status,
    payer: row.payer,
    error_reason: row.error_reason,
  };
}

/** undefined column / schema cache miss — единственный случай, когда помогает retry. */
function isMissingColumn(error: { code?: string | null; message: string }): boolean {
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  return /column .* does not exist|could not find the '.*' column/i.test(error.message);
}

/** Одна точка для лога вставки: дубль tx — не ошибка, а ожидаемый ретрай. */
function warnInsertFailure(
  row: X402PaymentLogRow,
  error: { code?: string | null; message: string },
): void {
  if (error.code === '23505') {
    // Тот же tx уже в журнале: строка есть, второе уведомление не нужно.
    console.warn('[x402/payments] duplicate tx, row kept:', row.tx_hash);
    return;
  }
  console.warn('[x402/payments] insert failed:', error.message, '| tx:', row.tx_hash);
}

/**
 * Пишет строку в `x402_payments` и (только при успехе) уведомляет админский
 * Telegram. Никогда не бросает: оплаченный ответ важнее строки журнала и чата.
 * Ошибки видно в логах процессора (`[x402/payments]`).
 *
 * `deps` — только для тестов (insert/send): в CI заданы dummy
 * `SUPABASE_*`/`TELEGRAM_*`, и без подмены тест сходил бы в сеть. В проде
 * параметр не передаётся: insert идёт в `serviceClient()`, отправка — в
 * админский бот через `sendTelegram`.
 */
export interface X402PaymentMeta {
  /** Сколько занял обработчик: p50/p95 в админке. */
  latencyMs?: number;
  /** Один id на запрос: связывает платёж и 402-челлендж. */
  requestId?: string;
}

export async function logX402Payment(
  request: Request,
  response: Response,
  settings: X402Settings | null,
  deps: X402PaymentLogDeps = {},
  meta: X402PaymentMeta = {},
): Promise<void> {
  try {
    const row = settlementLogRow(request, response, settings);
    if (!row) {
      /*
       * Строки нет. Два случая, оба важны для диагностики:
       *   • 4xx с подписью и без маркера обработчика → verify не прошёл
       *     (невалидная подпись, чужой платёж) — денег нет, в журнал не пишем;
       *   • 2xx с подписью, но без разбираемого PAYMENT-RESPONSE — settle мог
       *     пройти, а учёт потерян. Это уже повод для алерта, а не тишины.
       */
      if (paymentSignatureHeader(request)) {
        if (response.status >= 400) {
          console.warn('[x402/payments] pre-verify failure:', response.status);
        } else {
          console.warn('[x402/payments] settled response without decodable receipt');
        }
      }
      return;
    }

    // Статус Bazaar читаем до записи: подпись есть только в исходном запросе.
    const bazaar = bazaarStatusFromRequest(request);
    row.bazaar_status = bazaar;
    row.request_id = meta.requestId ?? randomUUID();
    row.latency_ms = meta.latencyMs ?? null;

    const persisted = await persistPaymentRow(row, deps);
    if (!persisted) return;

    if (row.status === 'success') {
      await notifyX402Payment(row, bazaar, deps);
    }
  } catch (error) {
    console.warn(
      '[x402/payments] log failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}

/* ---------------------------- 402-челленджи ------------------------------- */

export type X402ChallengeKind = 'discovery' | 'paid';

/**
 * Строка `x402_challenges` — ровно то, что нужно воронке «увидел цену →
 * заплатил». GET-discovery отделён от paid-POST: индексаторы и сканеры не
 * должны раздувать знаменатель конверсии покупателей.
 */
export interface X402ChallengeLogRow {
  kind: X402ChallengeKind;
  resource: string;
  method: string;
  has_signature: boolean;
  http_status: number;
  ip_hash: string | null;
  user_agent: string | null;
  request_id: string | null;
}

/** IP из прокси-заголовков; наружу уходит только hash, не адрес. */
function clientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || null;
  return request.headers.get('x-real-ip')?.trim() || null;
}

export function hashX402Ip(ip: string | null): string | null {
  if (!ip) return null;
  return createHash('sha256').update(ip, 'utf8').digest('hex').slice(0, 32);
}

/**
 * Что писать в `x402_challenges` по паре «запрос → ответ». Чистая функция:
 * только 402-ответы, остальное — не челлендж. `null` — писать нечего.
 */
export function challengeLogRow(
  request: Request,
  response: Response,
  meta: X402PaymentMeta = {},
): X402ChallengeLogRow | null {
  if (response.status !== 402) return null;

  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  return {
    kind: method === 'GET' ? 'discovery' : 'paid',
    resource: `${url.pathname}${url.search}`.slice(0, 500),
    method,
    has_signature: Boolean(paymentSignatureHeader(request)),
    http_status: response.status,
    ip_hash: hashX402Ip(clientIp(request)),
    user_agent: request.headers.get('user-agent')?.slice(0, 300) ?? null,
    request_id: meta.requestId ?? null,
  };
}

export interface X402ChallengeLogDeps {
  /** Только для тестов: подмена записи, иначе тест дёрнул бы Supabase. */
  insert?: (
    row: X402ChallengeLogRow,
  ) => Promise<{ error: { code?: string | null; message: string } | null }>;
}

/**
 * Best-effort запись 402-челленджа. Никогда не бросает и не влияет на ответ:
 * челлендж уже отдан клиенту, а аналитика не важнее платежа.
 */
export async function logX402Challenge(
  request: Request,
  response: Response,
  deps: X402ChallengeLogDeps = {},
  meta: X402PaymentMeta = {},
): Promise<void> {
  try {
    const row = challengeLogRow(request, response, meta);
    if (!row) return;

    if (deps.insert) {
      await deps.insert(row);
      return;
    }

    const client = serviceClient();
    if (!client) return;

    const { error } = await client
      .from('x402_challenges')
      .insert(row)
      .abortSignal(AbortSignal.timeout(INSERT_TIMEOUT_MS));
    if (error) {
      if (isMissingColumn(error) || /does not exist|schema cache|could not find the table/i.test(error.message)) {
        // Миграция 128 не применена: не спамим в логи на каждый 402.
        return;
      }
      console.warn('[x402/challenges] insert failed:', error.message);
    }
  } catch (error) {
    console.warn(
      '[x402/challenges] log failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}
