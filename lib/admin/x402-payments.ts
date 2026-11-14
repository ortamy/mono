import { serviceClient } from '@/lib/store/supabase';

import type { B2aMetricSummary, X402DailyPoint } from './metrics-types';
import { summarizeServiceChecks, type ServiceCheckRow } from './service-checks';
import { DAY_MS, dateKeyOf, inRange, lastDateKeys } from './time';
import {
  ADMIN_X402_STATUSES,
  type AdminX402PaymentRow,
  type AdminX402PaymentsSummary,
  type AdminX402Status,
} from './types';
import {
  summarizeX402Challenges,
  type AdminX402ChallengeRow,
} from './x402-challenges';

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
  /** Поля 128; при чтении до миграции их просто нет. */
  bazaar_status?: string | null;
  facilitator_host?: string | null;
  network?: string | null;
  http_status?: number | null;
  latency_ms?: number | null;
  error_class?: string | null;
  quoted_amount_usd?: number | string | null;
  request_id?: string | null;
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
    bazaarStatus:
      row.bazaar_status === 'declared' || row.bazaar_status === 'absent'
        ? row.bazaar_status
        : null,
    facilitatorHost: row.facilitator_host?.trim() || null,
    network: row.network?.trim() || null,
    httpStatus: typeof row.http_status === 'number' ? row.http_status : null,
    latencyMs: typeof row.latency_ms === 'number' ? row.latency_ms : null,
    errorClass: row.error_class?.trim() || null,
    quotedAmountUsd: row.quoted_amount_usd !== null && row.quoted_amount_usd !== undefined
      ? usdc(row.quoted_amount_usd)
      : null,
    requestId: row.request_id?.trim() || null,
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

export interface B2aSummaryOptions {
  now?: Date;
  /** Окно основного среза. По умолчанию 30 дней, как у остальных метрик. */
  windowDays?: number;
  /** `unavailable` — журнал не прочитан; UI обязан показать это, а не нули. */
  source?: 'supabase' | 'unavailable';
  /** Настроен ли приём x402 (X402_PAY_TO). false — роут отвечает 503. */
  configured?: boolean;
  /** Лимит выборки: нужен, чтобы честно пометить `truncated`. */
  limit?: number;
  /** 402-челленджи за окно; `undefined` — таблицы пока нет (128 не применена). */
  challenges?: readonly AdminX402ChallengeRow[] | null;
  /** Пробы доступности за 24 ч; `undefined` — таблицы пока нет. */
  serviceChecks?: readonly ServiceCheckRow[] | null;
}

/** Сколько дней рисуем в дневном ряду B2A. */
const B2A_DAILY_DAYS = 90;

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundRate(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Перцентиль по уже собранным значениям; `null` — данных нет. */
function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index] as number);
}

function parseMs(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * B2A-срез из уже прочитанных строк журнала. Чистая функция: сеть и БД не
 * трогает, поэтому проверяется тестом на фикстурах.
 *
 * Границы те же, что у остальных метрик: календарные дни Тбилиси для графика,
 * полуинтервал `[from, now)` для сумм. Выручка — только `success`; у `failed`
 * в `amount` объявленная цена, а не списание (миграция 126).
 *
 * `uniquePayers` и `repeatPayers` считаются только по успешным вызовам: адрес
 * плательщика у неуспешной попытки часто отсутствует, и раздувать ими базу
 * «покупателей» значило бы выдавать попытки за клиентов.
 */
export function buildB2aSummary(
  payments: readonly AdminX402PaymentRow[],
  options: B2aSummaryOptions = {},
): B2aMetricSummary {
  const now = options.now ?? new Date();
  const windowDays = Math.max(1, Math.floor(options.windowDays ?? 30));
  const source = options.source ?? 'supabase';
  const nowMs = now.getTime();
  const to = nowMs + 1;
  const from24 = nowMs - DAY_MS;
  const fromWindow = nowMs - windowDays * DAY_MS;
  const fromPrevious = fromWindow - windowDays * DAY_MS;
  const fromDaily = nowMs - B2A_DAILY_DAYS * DAY_MS;

  const keys = lastDateKeys(now, B2A_DAILY_DAYS);
  const dailyByKey = new Map<string, X402DailyPoint>(
    keys.map((date) => [date, { date, success: 0, failed: 0, revenueUsd: 0 }]),
  );

  let revenue24hUsd = 0;
  let revenue30dUsd = 0;
  let revenuePrev30dUsd = 0;
  let calls24h = 0;
  let calls30d = 0;
  let callsPrev30d = 0;
  let failed24h = 0;
  let failed30d = 0;

  let lastSettledAt: string | null = null;
  let lastSettledMs = Number.NEGATIVE_INFINITY;
  let lastSettledUsd: number | null = null;
  let lastPayer: string | null = null;

  let lastFailedAt: string | null = null;
  let lastFailedMs = Number.NEGATIVE_INFINITY;
  let lastErrorReason: string | null = null;

  const payerCalls = new Map<string, { calls: number; revenueUsd: number }>();
  let bazaarDeclared = 0;
  let bazaarAbsent = 0;
  const errorCounts = new Map<string, number>();
  const latencies: number[] = [];

  for (const payment of payments) {
    const at = parseMs(payment.createdAt);
    if (at === null) continue;

    const in24h = inRange(payment.createdAt, from24, to);
    const inWindow = inRange(payment.createdAt, fromWindow, to);
    const inPrevious = inRange(payment.createdAt, fromPrevious, fromWindow);
    const inDaily = inRange(payment.createdAt, fromDaily, to);

    if (inWindow) {
      if (payment.bazaarStatus === 'declared') bazaarDeclared += 1;
      else if (payment.bazaarStatus === 'absent') bazaarAbsent += 1;
      if (typeof payment.latencyMs === 'number' && Number.isFinite(payment.latencyMs)) {
        latencies.push(payment.latencyMs);
      }
    }

    if (payment.status === 'success') {
      if (in24h) {
        calls24h += 1;
        revenue24hUsd += payment.amount;
      }
      if (inWindow) {
        calls30d += 1;
        revenue30dUsd += payment.amount;

        const payer = payment.payer?.trim().toLowerCase() ?? null;
        if (payer) {
          const current = payerCalls.get(payer) ?? { calls: 0, revenueUsd: 0 };
          current.calls += 1;
          current.revenueUsd += payment.amount;
          payerCalls.set(payer, current);
        }
      }
      if (inDaily) {
        const point = dailyByKey.get(dateKeyOf(payment.createdAt));
        if (point) {
          point.success += 1;
          point.revenueUsd = roundMoney(point.revenueUsd + payment.amount);
        }
      }
      if (inPrevious) {
        callsPrev30d += 1;
        revenuePrev30dUsd += payment.amount;
      }

      if (at > lastSettledMs) {
        lastSettledMs = at;
        lastSettledAt = payment.createdAt;
        lastSettledUsd = payment.amount;
        lastPayer = payment.payer;
      }
      continue;
    }

    if (in24h) failed24h += 1;
    if (inWindow) failed30d += 1;
    if (inDaily) {
      const point = dailyByKey.get(dateKeyOf(payment.createdAt));
      if (point) point.failed += 1;
    }

    const errorClass = payment.errorClass?.trim() || 'unknown';
    if (inWindow) {
      errorCounts.set(errorClass, (errorCounts.get(errorClass) ?? 0) + 1);
    }

    if (at > lastFailedMs) {
      lastFailedMs = at;
      lastFailedAt = payment.createdAt;
      lastErrorReason = payment.errorReason;
    }
  }

  let uniquePayers30d = 0;
  let repeatPayers30d = 0;
  let totalRevenue = 0;
  let topPayerRevenue = 0;

  payerCalls.forEach((entry) => {
    uniquePayers30d += 1;
    if (entry.calls >= 2) repeatPayers30d += 1;
    totalRevenue += entry.revenueUsd;
    if (entry.revenueUsd > topPayerRevenue) topPayerRevenue = entry.revenueUsd;
  });

  const attempts24h = calls24h + failed24h;
  const challenges = summarizeX402Challenges(options.challenges ?? []);
  const services = summarizeServiceChecks(options.serviceChecks ?? []);
  const bazaarTotal = bazaarDeclared + bazaarAbsent;
  const probes = services.latest;

  return {
    source,
    configured: options.configured ?? true,
    windowDays,
    revenue24hUsd: roundMoney(revenue24hUsd),
    revenue30dUsd: roundMoney(revenue30dUsd),
    revenuePrev30dUsd: roundMoney(revenuePrev30dUsd),
    calls24h,
    calls30d,
    callsPrev30d,
    failed24h,
    failed30d,
    settleRate24hPct: attempts24h > 0 ? roundRate((calls24h / attempts24h) * 100) : null,
    uniquePayers30d,
    repeatPayers30d,
    topPayerSharePct:
      totalRevenue > 0 ? roundRate((topPayerRevenue / totalRevenue) * 100) : null,
    lastSettledAt,
    lastSettledUsd,
    lastPayer,
    lastFailedAt,
    lastErrorReason,
    bazaar: {
      declared: bazaarDeclared,
      absent: bazaarAbsent,
      declaredPct: bazaarTotal > 0 ? roundRate((bazaarDeclared / bazaarTotal) * 100) : null,
    },
    errors: Array.from(errorCounts.entries())
      .map(([errorClass, count]) => ({ errorClass, count }))
      .sort((left, right) => right.count - left.count),
    challenges30d: challenges.paidChallenges,
    signedChallenges30d: challenges.signedChallenges,
    discoveryChallenges30d: challenges.discoveryChallenges,
    challengeToSettlePct:
      challenges.paidChallenges > 0
        ? roundRate(Math.min(100, (calls30d / challenges.paidChallenges) * 100))
        : null,
    availability24hPct: services.availabilityPct,
    lastProbeAt: services.lastProbeAt,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    probes: {
      paidApiOk: probes.paid_api ? probes.paid_api.ok : null,
      openapiOk: probes.openapi ? probes.openapi.ok : null,
      wellKnownOk: probes['402index_file'] ? probes['402index_file'].ok : null,
    },
    daily: keys.map((key) => dailyByKey.get(key) as X402DailyPoint),
    rowsRead: payments.length,
    truncated: options.limit !== undefined && payments.length >= options.limit,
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

const LEGACY_COLUMNS =
  'id, service_id, amount, asset, tx_hash, status, payer, error_reason, created_at';
const FULL_COLUMNS =
  `${LEGACY_COLUMNS}, bazaar_status, facilitator_host, network, http_status, ` +
  'latency_ms, error_class, quoted_amount_usd, request_id';

function isMissingColumnError(error: { code?: string | null; message: string }): boolean {
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  return /column .* does not exist|could not find the '.*' column/i.test(error.message);
}

function toPayments(data: unknown): AdminX402PaymentRow[] {
  return ((data ?? []) as unknown as X402PaymentDbRow[])
    .map(adminX402PaymentFromRow)
    .filter((payment): payment is AdminX402PaymentRow => payment !== null);
}

/**
 * Журнал x402 для админки. Новые сверху по `created_at` — единственной дате,
 * которая есть у любой строки (у `failed` `tx_hash` вообще отсутствует).
 *
 * Чтение двухступенчатое: сначала колонки 128, при их отсутствии — колонки 126.
 * Это позволяет выкатить код до миграции без падения всего журнала.
 */
export async function listX402Payments(
  query: AdminX402PaymentsQuery = {},
): Promise<AdminX402PaymentsResult> {
  const limit = Math.min(Math.max(Math.floor(query.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);

  const client = serviceClient();
  if (!client) {
    return { payments: [], summary: summarizeX402Payments([]), available: false };
  }

  const since = sinceIso(query.days);

  const run = async (columns: string) => {
    let request = client
      .from('x402_payments')
      .select(columns)
      .order('created_at', { ascending: false })
      .range(0, limit - 1);
    if (query.status) request = request.eq('status', query.status);
    if (since) request = request.gte('created_at', since);
    return request;
  };

  let result = await run(FULL_COLUMNS);
  if (result.error && isMissingColumnError(result.error)) {
    result = await run(LEGACY_COLUMNS);
  }

  if (result.error) {
    console.error('[admin/x402-payments] read failed:', result.error.code ?? '', result.error.message);
    if (result.error.code === '42P01' || MISSING_TABLE.test(result.error.message)) {
      throw new X402PaymentStoreError(
        'Журнал x402 не создан: примените миграцию 126_x402_payments.sql',
        'MISSING_TABLE',
      );
    }
    throw new X402PaymentStoreError('Не удалось прочитать журнал x402', 'READ_FAILED');
  }

  const payments = toPayments(result.data);
  return { payments, summary: summarizeX402Payments(payments), available: true };
}

export interface AdminX402PaymentsAllResult {
  payments: AdminX402PaymentRow[];
  available: boolean;
  /** true — упёрлись в `maxRows`; суммы могут быть занижены. */
  truncated: boolean;
}

/**
 * Все строки окна для метрик, а не первый экран.
 *
 * PostgREST отдаёт максимум ~1000 строк на запрос, поэтому «всё время» на
 * одном `.limit()` молча занижает выручку. Здесь — постраничное чтение до
 * `maxRows`; на текущем объёме это дешевле SQL-агрегата и не требует 128.
 * Когда строк станет больше — заменить на RPC, контракт не поменяется.
 */
export async function listAllX402Payments(options: {
  days?: number;
  maxRows?: number;
} = {}): Promise<AdminX402PaymentsAllResult> {
  const client = serviceClient();
  if (!client) return { payments: [], available: false, truncated: false };

  const maxRows = Math.min(Math.max(Math.floor(options.maxRows ?? 20_000), 1), 20_000);
  const pageSize = 1000;
  const since = sinceIso(options.days);
  const payments: AdminX402PaymentRow[] = [];
  let columns = FULL_COLUMNS;
  let offset = 0;
  let truncated = false;

  while (payments.length < maxRows) {
    let request = client
      .from('x402_payments')
      .select(columns)
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (since) request = request.gte('created_at', since);

    let result = await request;
    if (result.error && isMissingColumnError(result.error) && columns === FULL_COLUMNS) {
      columns = LEGACY_COLUMNS;
      result = await client
        .from('x402_payments')
        .select(columns)
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1)
        .gte('created_at', since ?? '1970-01-01T00:00:00.000Z');
    }

    if (result.error) {
      if (result.error.code === '42P01' || MISSING_TABLE.test(result.error.message)) {
        throw new X402PaymentStoreError(
          'Журнал x402 не создан: примените миграцию 126_x402_payments.sql',
          'MISSING_TABLE',
        );
      }
      throw new X402PaymentStoreError('Не удалось прочитать журнал x402', 'READ_FAILED');
    }

    const page = toPayments(result.data);
    payments.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
    if (offset >= maxRows) {
      truncated = true;
      break;
    }
  }

  return { payments, available: true, truncated };
}
