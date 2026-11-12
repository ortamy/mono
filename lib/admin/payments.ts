import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { isMarketplaceTier, type MarketplaceTier } from '@/lib/marketplace/types';
import { PAID_STATUSES } from './orders';
import type { PaidPlan, PaymentMethod } from './types';

/**
 * Книга выручки для админки.
 *
 * **Чтение** идёт из `orders` (миграция 106): таблица `payments` удалена в
 * `105_drop_legacy`, и запрос к ней ронял и воронку, и агентские бизнес-метрики.
 * Успешные заказы определяет общий предикат `PAID_STATUSES` из `./orders`.
 *
 * **Запись** (`createPayment`, `findPaymentByNote`, `findRecentDuplicatePayment`)
 * осталась от прежней модели и сейчас не вызывается ни из одного места: деньги
 * живут в `orders`, доступ — в `entitlements`. Её трогать не нужно, пока не
 * решили удалять легаси.
 *
 * Файловый fallback (`data/payments.json`) сохранён для локальной разработки и
 * тестов: `orders` — таблица Supabase, файлового стора у неё нет.
 */

const FILE_PATH = process.env.MONO_PAYMENTS_STORE || join(process.cwd(), 'data', 'payments.json');

export interface PaymentInput {
  accountId: string;
  plan: PaidPlan;
  /** Товар/тариф маркетплейса; null у тарифов и аддонов. */
  productId?: string | null;
  tier?: MarketplaceTier | null;
  amount: number;
  currency?: string;
  paidAt: string;
  method: PaymentMethod;
  note?: string;
  createdBy?: string;
  /**
   * Провенанс криптоплатежа: каким шлюзом пришёл и его идентификатор.
   * Необязательные — ручной перевод их не имеет, а колонки в БД допускают null.
   */
  provider?: string;
  providerPaymentId?: string;
  /** Сколько реально пришло после комиссии шлюза (например, 48.51 из 49). */
  valueForwarded?: number;
}

/**
 * Строка книги выручки для админки.
 *
 * Источник — `orders`, поэтому `plan` здесь не тариф аккаунта (`PaidPlan`), а
 * SKU заказа: `os-base` у подписки, slug агента/связки у остальных. Именно
 * поэтому интерфейс больше не наследует `PaymentInput` — у того `plan: PaidPlan`
 * и он принадлежит легаси-записи.
 */
export interface AdminPayment {
  id: string;
  accountId: string;
  /** SKU заказа: `os-base`, slug агента/связки. */
  plan: string;
  /** Опциональны: так их отдаёт легаси-запись (`PaymentInput`), читатель их не использует. */
  productId?: string | null;
  tier?: MarketplaceTier | null;
  amount: number;
  currency: string;
  /** Дата денег; у заказа без `paid_at` (comp-выдача) — дата создания. */
  paidAt: string;
  method: PaymentMethod;
  note?: string;
  /** Провенанс: `blockbee` / `manual` / `stripe`. */
  provider?: string;
  /** Адрес BlockBee или id Stripe. */
  providerPaymentId?: string;
  /** Легаси-поля прежней записи: из `orders` не заполняются. */
  valueForwarded?: number;
  createdBy?: string;
  createdAt: string;
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFilePayments(): AdminPayment[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as AdminPayment[]) : [];
  } catch (error) {
    console.warn('[payments] store is not readable:', error instanceof Error ? error.message : error);
    return [];
  }
}

function writeFilePayments(payments: AdminPayment[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(payments, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

export async function createPayment(input: PaymentInput): Promise<AdminPayment> {
  const currency = input.currency || 'USD';

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const row: Record<string, unknown> = {
      account_id: input.accountId,
      plan: input.plan,
      amount: input.amount,
      currency,
      paid_at: input.paidAt,
      method: input.method,
      note: input.note?.slice(0, 1000) || null,
      created_by: input.createdBy?.slice(0, 120) || null,
      // Провенанс: без этих полей в книге выручки криптоплатёж не отличить от
      // ручного перевода, а сверку с блокчейном приходится делать по памяти.
      provider: input.provider?.slice(0, 40) || null,
      provider_payment_id: input.providerPaymentId?.slice(0, 200) || null,
      value_forwarded: Number.isFinite(input.valueForwarded) ? input.valueForwarded : null,
    };

    // Поля 082 отправляем только для агентского платежа: база без миграции не
    // должна отвергать обычный платёж за тариф/аддон.
    if (input.productId) row.product_id = input.productId;
    if (input.tier) row.tier = input.tier;

    const { data, error } = await client
      .from('payments')
      .insert(row)
      .select('*')
      .single();

    if (error) throw new Error(error.message);

    return {
      id: (data as { id: string }).id,
      accountId: input.accountId,
      plan: input.plan,
      productId: input.productId ?? null,
      tier: input.tier ?? null,
      amount: input.amount,
      currency,
      paidAt: input.paidAt,
      method: input.method,
      note: input.note,
      createdBy: input.createdBy,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      valueForwarded: input.valueForwarded,
      createdAt: (data as { created_at: string }).created_at,
    };
  }

  const payment: AdminPayment = {
    ...input,
    id: randomUUID(),
    currency,
    createdAt: new Date().toISOString(),
  };

  const task = writeQueue.then(() => {
    const payments = readFilePayments();
    payments.push(payment);
    writeFilePayments(payments.slice(-5000));
  });
  writeQueue = task.catch(() => undefined);
  await task;
  return payment;
}

/**
 * Платёж по заметке — проверка идемпотентности перед записью.
 *
 * Заметка у криптоплатежей равна идентификатору счёта у провайдера, поэтому
 * «уже есть» однозначно означает «этот платёж обработан». Ошибку чтения не
 * глотаем: не зная, обработан ли платёж, вызывающая сторона должна выбрать
 * повтор, а не молча записать второй и включить тариф дважды.
 */
export async function findPaymentByNote(note: string): Promise<{ id: string } | null> {
  const trimmed = note.slice(0, 1000);
  if (!trimmed) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client
      .from('payments')
      .select('id')
      .eq('note', trimmed)
      .limit(1);

    if (error) throw new Error(error.message);

    const row = Array.isArray(data) ? data[0] : null;
    return row && typeof (row as { id?: unknown }).id === 'string'
      ? { id: (row as { id: string }).id }
      : null;
  }

  const payment = readFilePayments().find((item) => item.note === trimmed);
  return payment ? { id: payment.id } : null;
}
/* -------------------------------------------------------------------------- */
/* Чтение книги                                                               */
/* -------------------------------------------------------------------------- */

export interface PaymentQuery {
  /** За сколько последних дней. 0 или undefined — всё время. */
  days?: number;
  accountId?: string;
  limit?: number;
}

/** Суммы по валютам: складывать USD и GEL в одно число нельзя. */
export interface PaymentTotals {
  count: number;
  byCurrency: { currency: string; amount: number }[];
}

export interface PaymentListResult {
  payments: AdminPayment[];
  totals: PaymentTotals;
}

/** Кэп на выборку: админке не нужна вся история за три года на одном экране. */
const MAX_PAYMENTS = 1000;

function summarize(payments: readonly AdminPayment[]): PaymentTotals {
  const sums = new Map<string, number>();

  for (const payment of payments) {
    const currency = payment.currency || 'USD';
    sums.set(currency, (sums.get(currency) ?? 0) + (Number.isFinite(payment.amount) ? payment.amount : 0));
  }

  return {
    count: payments.length,
    byCurrency: Array.from(sums.entries())
      .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
      .sort((left, right) => right.amount - left.amount),
  };
}

function sinceDate(days: number | undefined): string | null {
  if (!days || !Number.isFinite(days) || days <= 0) return null;
  return new Date(Date.now() - Math.floor(days) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Книга платежей для админки.
 *
 * До этой функции `payments` была write-only: платёж записывался при активации
 * тарифа и больше нигде не читался. Вопрос «сколько я получил в октябре и от
 * кого» не имел ответа в интерфейсе.
 *
 * Фильтр по дате идёт по `paid_at` (дата перевода), а не `created_at` (когда
 * нажали кнопку): администратор вводит дату платежа руками, и она может быть
 * задним числом. Сортировка тоже по `paid_at`, при равенстве — по `created_at`.
 */
export async function listPayments(query: PaymentQuery = {}): Promise<PaymentListResult> {
  const limit = Math.min(Math.max(query.limit ?? 500, 1), MAX_PAYMENTS);
  const since = sinceDate(query.days);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    /*
     * После 105 единственная книга денег — `orders`. Берём только успешные
     * статусы (`PAID_STATUSES`): refunded/cancelled/expired в выручку не входят.
     * Окно и сортировка — по `paid_at`: это дата денег, и она может быть
     * задним числом. У comp-выдачи `paid_at` пуст, поэтому в окно она не
     * попадает, но в «всё время» (days = 0) видна с датой создания.
     */
    let request = client
      .from('orders')
      .select(
        'id, account_id, kind, sku_id, product_id, tier, status, amount_usd, currency, ' +
          'provider, provider_ref, note, paid_at, created_at',
      )
      .in('status', [...PAID_STATUSES])
      .order('paid_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(limit);

    if (query.accountId) request = request.eq('account_id', query.accountId);
    if (since) request = request.gte('paid_at', since);

    const { data, error } = await request;
    if (error) throw new Error(error.message);

    const payments = ((data || []) as unknown as OrderPaymentRow[]).map(paymentFromOrderRow);
    return { payments, totals: summarize(payments) };
  }

  const sinceMs = since ? Date.parse(since) : null;
  const payments = readFilePayments()
    .filter((payment) => {
      if (query.accountId && payment.accountId !== query.accountId) return false;
      if (sinceMs === null) return true;
      const paidMs = Date.parse(payment.paidAt);
      return Number.isFinite(paidMs) ? paidMs >= sinceMs : true;
    })
    .sort((left, right) => {
      const byPaid = right.paidAt.localeCompare(left.paidAt);
      return byPaid !== 0 ? byPaid : right.createdAt.localeCompare(left.createdAt);
    })
    .slice(0, limit);

  return { payments, totals: summarize(payments) };
}

/**
 * Похожий платёж, записанный только что.
 *
 * Защита от двойного клика по «Активировать тариф»: уникальный индекс на
 * `payments.note` ручные платежи не ловит (note у них пустой), а повторная
 * активация ещё раз начислит партнёрскую комиссию. Окно короткое — минута:
 * два реальных перевода от одного клиента в одну минуту на одну сумму
 * практически невозможны, а ложный отказ стоит одного повторного нажатия.
 */
export async function findRecentDuplicatePayment(input: {
  accountId: string;
  plan: string;
  amount: number;
  paidAt: string;
  withinSeconds?: number;
}): Promise<{ id: string } | null> {
  const windowMs = Math.max(1, input.withinSeconds ?? 60) * 1000;
  const cutoff = Date.now() - windowMs;
  const sameAmount = (value: unknown) => Math.abs(Number(value) - input.amount) < 0.005;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client
      .from('payments')
      .select('id, account_id, plan, amount, paid_at, created_at')
      .eq('account_id', input.accountId)
      .eq('plan', input.plan)
      .eq('paid_at', input.paidAt)
      .gte('created_at', new Date(cutoff).toISOString())
      .limit(5);

    if (error) throw new Error(error.message);

    const match = ((data || []) as { id: string; amount: number | string }[]).find((row) =>
      sameAmount(row.amount),
    );
    return match ? { id: match.id } : null;
  }

  const match = readFilePayments().find((payment) => {
    if (payment.accountId !== input.accountId) return false;
    if (payment.plan !== input.plan) return false;
    if (payment.paidAt !== input.paidAt) return false;
    if (!sameAmount(payment.amount)) return false;
    return Date.parse(payment.createdAt) >= cutoff;
  });

  return match ? { id: match.id } : null;
}

/** Колонки `orders`, нужные книге выручки (не весь заказ). */
interface OrderPaymentRow {
  id: string;
  account_id: string | null;
  kind: string;
  sku_id: string;
  product_id: string | null;
  tier: string | null;
  status: string;
  amount_usd: number | string;
  currency: string | null;
  provider: string | null;
  provider_ref: string | null;
  note: string | null;
  paid_at: string | null;
  created_at: string;
}

/**
 * `orders.provider` → админский `PaymentMethod`.
 *
 * У заказа провайдер отвечает на вопрос «через что пришли деньги», у админского
 * DTO — «каким способом»; это одно и то же, но словари разные.
 */
function methodFromProvider(provider: string | null): PaymentMethod {
  if (provider === 'blockbee') return 'crypto';
  if (provider === 'stripe') return 'card';
  return 'bank_transfer';
}

function paymentFromOrderRow(row: OrderPaymentRow): AdminPayment {
  const createdAt = row.created_at;
  return {
    id: row.id,
    accountId: row.account_id ?? '',
    plan: row.sku_id,
    productId: row.product_id ?? null,
    tier: isMarketplaceTier(row.tier) ? row.tier : null,
    amount: Number(row.amount_usd) || 0,
    currency: row.currency || 'USD',
    paidAt: row.paid_at ?? createdAt,
    method: methodFromProvider(row.provider),
    note: row.note ?? undefined,
    provider: row.provider ?? undefined,
    providerPaymentId: row.provider_ref ?? undefined,
    createdAt,
  };
}
