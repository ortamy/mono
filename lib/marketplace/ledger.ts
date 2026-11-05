import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Клиент кредитного журнала (миграция 088).
 *
 * Единственный путь к деньгам: резерв до запуска, фиксация факта после,
 * обязательный возврат при ошибке. Все операции — RPC `consume_credits` /
 * `settle_credits` / `refund_credits`: атомарность и идемпотентность живут в
 * Postgres, а не в TypeScript. Приложение только передаёт параметры и разбирает
 * ответ.
 *
 * Fail closed: нет базы или RPC — `store-unavailable`, запуск закрывается.
 * Файлового fallback здесь нет намеренно: локальный JSON не переживёт рестарт,
 * и «оплачено» стало бы ложью. Это тот же принцип, что у orders/entitlements.
 */

/** Подтверждённый резерв. Значения — снимок счётчика на момент списания. */
export interface CreditReservation {
  ledgerId: string;
  /** Сколько зарезервировано под текущий прогон (верхняя граница). */
  planned: number;
  /** Списано за период до этого резерва. */
  used: number;
  /** Включая этот резерв. */
  reserved: number;
  /** Остаток после резерва. */
  remaining: number;
  /** Лимит периода, с которым сверялись. */
  limit: number;
}

export type ReserveFailureCode =
  | 'quota-exceeded'
  | 'store-unavailable'
  | 'invalid'
  | 'conflict';

export type ReserveResult =
  | { ok: true; reservation: CreditReservation }
  | {
      ok: false;
      code: ReserveFailureCode;
      message: string;
      used: number;
      remaining: number;
    };

export type LedgerOutcome =
  | { ok: true; charged: number; refunded: number }
  | { ok: false; code: 'store-unavailable' | 'rejected'; message: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function intOr(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return fallback;
}

function reasonToCode(reason: string): ReserveFailureCode {
  if (reason === 'quota') return 'quota-exceeded';
  if (reason === 'conflict') return 'conflict';
  return 'invalid';
}

function logFailure(operation: string, error: unknown): void {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown error';
  console.warn(`[marketplace/ledger] ${operation} failed:`, message.slice(0, 200));
}

export interface ReserveCreditsInput {
  accountId: string;
  productId: string;
  /** `YYYY-MM-DD`, начало периода (UTC-месяц). */
  periodDate: string;
  planned: number;
  /** Лимит периода, прочитанный из entitlement, а не из тела запроса. */
  limit: number;
  /** Ключ повтора: `run:<uuid>`; повтор с тем же ключом не спишет второй раз. */
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}

/**
 * Зарезервировать кредиты под прогон.
 *
 * `limit` приходит из entitlement: клиент не может прислать себе лимит. RPC
 * блокирует строку счётчика `for update`, поэтому два параллельных запроса
 * сериализуются: второй видит резерв первого и получает `quota-exceeded`.
 */
export async function reserveCredits(input: ReserveCreditsInput): Promise<ReserveResult> {
  if (!input.accountId || !input.productId || !input.idempotencyKey) {
    return { ok: false, code: 'invalid', message: 'Некорректные параметры списания', used: 0, remaining: 0 };
  }
  if (!Number.isFinite(input.limit) || input.limit < 0) {
    return { ok: false, code: 'invalid', message: 'Лимит тарифа не настроен', used: 0, remaining: 0 };
  }

  try {
    if (!(await isSupabaseReady())) {
      return {
        ok: false,
        code: 'store-unavailable',
        message: 'Кредитный журнал недоступен: запуск временно закрыт',
        used: 0,
        remaining: 0,
      };
    }

    const client = serviceClient();
    if (!client) {
      return {
        ok: false,
        code: 'store-unavailable',
        message: 'Кредитный журнал недоступен: запуск временно закрыт',
        used: 0,
        remaining: 0,
      };
    }

    const { data, error } = await client.rpc('consume_credits', {
      p_account_id: input.accountId,
      p_product_id: input.productId,
      p_period_start: input.periodDate,
      p_planned: Math.max(1, Math.round(input.planned)),
      p_limit: Math.max(0, Math.round(input.limit)),
      p_idempotency_key: input.idempotencyKey,
      p_metadata: input.metadata ?? {},
    });

    if (error) {
      logFailure('consume_credits', error.message);
      return {
        ok: false,
        code: 'store-unavailable',
        message: 'Не удалось проверить лимит задач — запуск временно закрыт',
        used: 0,
        remaining: 0,
      };
    }

    const row = asRecord(data);
    if (!row) {
      return {
        ok: false,
        code: 'store-unavailable',
        message: 'Кредитный журнал вернул пустой ответ — запуск закрыт',
        used: 0,
        remaining: 0,
      };
    }

    const used = intOr(row.used);
    const remaining = intOr(row.remaining);
    const reason = typeof row.reason === 'string' ? row.reason : '';

    if (row.ok !== true) {
      return {
        ok: false,
        code: reasonToCode(reason),
        message:
          reason === 'quota'
            ? 'Лимит задач на период исчерпан'
            : 'Не удалось подтвердить лимит задач',
        used,
        remaining,
      };
    }

    const ledgerId = typeof row.ledgerId === 'string' ? row.ledgerId : '';
    if (!ledgerId) {
      // RPC без ledgerId — контракт нарушен; без него нельзя сделать settle/refund.
      return {
        ok: false,
        code: 'store-unavailable',
        message: 'Кредитный журнал не вернул идентификатор резерва — запуск закрыт',
        used,
        remaining,
      };
    }

    return {
      ok: true,
      reservation: {
        ledgerId,
        planned: intOr(row.planned, input.planned),
        used,
        reserved: intOr(row.reserved),
        remaining,
        limit: Math.max(0, Math.round(input.limit)),
      },
    };
  } catch (error) {
    logFailure('consume_credits', error);
    return {
      ok: false,
      code: 'store-unavailable',
      message: 'Кредитный журнал недоступен: запуск временно закрыт',
      used: 0,
      remaining: 0,
    };
  }
}

/**
 * Зафиксировать фактический расход и вернуть разницу.
 *
 * `actual` не может превысить резерв (RPC обрезает) — это защита от того, чтобы
 * счёт вырос уже после запуска. Идемпотентность по `ledgerId`: повторный settle
 * с другим числом не пересчитывает.
 */
export async function settleCredits(
  ledgerId: string,
  actual: number,
  runId: string | null = null,
): Promise<LedgerOutcome> {
  return runLedgerRpc('settle_credits', {
    p_ledger_id: ledgerId,
    p_actual: Math.max(0, Math.round(actual)),
    p_run_id: runId,
  });
}

/**
 * Вернуть кредиты за неудачный прогон.
 *
 * Обязательный вызов на любой ошибке/таймауте до выдачи результата: сбой
 * провайдера не должен стоить клиенту денег. Если прогон уже был settled,
 * RPC откатывает списанное; если нет — снимает резерв.
 */
export async function refundCredits(ledgerId: string, reason = 'run-failed'): Promise<LedgerOutcome> {
  return runLedgerRpc('refund_credits', {
    p_ledger_id: ledgerId,
    p_reason: reason.slice(0, 200),
  });
}

async function runLedgerRpc(
  name: 'settle_credits' | 'refund_credits',
  params: Record<string, unknown>,
): Promise<LedgerOutcome> {
  try {
    if (!ledgerIdPresent(params.p_ledger_id)) {
      return { ok: false, code: 'rejected', message: 'Нет идентификатора резерва' };
    }
    if (!(await isSupabaseReady())) {
      return { ok: false, code: 'store-unavailable', message: 'Кредитный журнал недоступен' };
    }

    const client = serviceClient();
    if (!client) {
      return { ok: false, code: 'store-unavailable', message: 'Кредитный журнал недоступен' };
    }

    const { data, error } = await client.rpc(name, params);
    if (error) {
      logFailure(name, error.message);
      return { ok: false, code: 'store-unavailable', message: 'Не удалось обновить кредиты' };
    }

    const row = asRecord(data);
    if (!row || row.ok !== true) {
      const reason = row && typeof row.reason === 'string' ? row.reason : '';
      return {
        ok: false,
        code: 'rejected',
        message:
          reason === 'not_found'
            ? 'Резерв не найден'
            : reason === 'already_refunded'
              ? 'Кредиты уже возвращены'
              : 'Операция с кредитами отклонена',
      };
    }

    return {
      ok: true,
      charged: intOr(row.charged),
      refunded: intOr(row.refunded),
    };
  } catch (error) {
    logFailure(name, error);
    return { ok: false, code: 'store-unavailable', message: 'Не удалось обновить кредиты' };
  }
}

function ledgerIdPresent(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}
