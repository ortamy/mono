import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import type {
  MarketplaceOrderKind,
  MarketplaceOrderProvider,
  MarketplaceOrderStatus,
  MarketplaceTier,
} from '@/lib/marketplace/types';

import { ADMIN_ORDER_STATUSES, type AdminOrderRow, type AdminOrderSummary } from './types';

/**
 * Чтение единой книги заказов (`orders`, миграция 106) для админки.
 *
 * После Большого взрыва старых книг денег больше нет: `payments`,
 * `payment_intents` и `marketplace_orders` удалены в 105. Заказ, сумма, шлюз и
 * срок доступа живут в `orders`, поэтому вкладка «Платежи» читает именно её.
 *
 * Файлового fallback здесь нет намеренно. Раньше JSON-стор спасал локальную
 * разработку, но после перехода на единый `orders` он стал бы вторым источником
 * правды о деньгах: заказ «оплачен» в файле и «не оплачен» в базе. Нет базы —
 * нет книги (fail closed), как и в `lib/marketplace/orders.ts`.
 *
 * Модуль только читает. Создание заказа — `lib/marketplace/orders.ts`, выдача
 * доступа — `lib/marketplace/activate.ts`: админка не должна уметь обходить
 * идемпотентность и гейт выдачи.
 */

const MISSING_TABLE = /does not exist|schema cache|Could not find the table/i;

/** Кэп на выборку: тот же смысл, что у книги платежей — один экран, не архив. */
const MAX_ORDERS = 1000;

/**
 * «Деньги получены»: `paid` — оплачен, `granted`/`fulfilled` — доступ уже
 * выдан/заказ закрыт. `refunded` в выручку не входит: деньги вернулись.
 *
 * Экспортируется, потому что тем же предикатом пользуются графики аналитики
 * (`lib/admin/analytics.ts`): две копии списка статусов разошлись бы молча.
 */
export const PAID_STATUSES: readonly MarketplaceOrderStatus[] = ['paid', 'granted', 'fulfilled'];

/** Ещё не деньги: заявка или выставленный счёт. */
const OPEN_STATUSES: readonly MarketplaceOrderStatus[] = ['requested', 'pending_payment'];

const ORDER_KINDS: readonly MarketplaceOrderKind[] = ['subscription', 'agent', 'bundle', 'service'];
const ORDER_PROVIDERS: readonly MarketplaceOrderProvider[] = ['manual', 'blockbee', 'stripe'];
const ORDER_TIERS: readonly MarketplaceTier[] = ['standard', 'mindful', 'super-smart'];

export class AdminOrderStoreError extends Error {
  readonly code: 'MISSING_TABLE' | 'NO_STORE';

  constructor(message: string, code: 'MISSING_TABLE' | 'NO_STORE' = 'MISSING_TABLE') {
    super(message);
    this.name = 'AdminOrderStoreError';
    this.code = code;
  }
}

/**
 * Сырая строка `orders` — ровно те колонки, которые читает админка.
 *
 * `items_snapshot` и `bundle_product_id` сюда не входят: состав связки нужен
 * странице выдачи, а не книге выручки, и тянуть JSONB на каждый экран незачем.
 */
interface OrderRow {
  id: string;
  account_id: string;
  kind: string;
  sku_id: string;
  product_id: string;
  tier: string | null;
  status: string;
  amount_usd: number | string;
  discount_usd: number | string | null;
  currency: string | null;
  provider: string;
  provider_ref: string | null;
  provider_invoice_url: string | null;
  provider_invoice_expires_at: string | null;
  promo_code: string | null;
  grant_expires_at: string | null;
  note: string | null;
  requested_at: string;
  paid_at: string | null;
  granted_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

function isOrderStatus(value: unknown): value is MarketplaceOrderStatus {
  return typeof value === 'string' && (ADMIN_ORDER_STATUSES as readonly string[]).includes(value);
}

function isOrderKind(value: unknown): value is MarketplaceOrderKind {
  return typeof value === 'string' && (ORDER_KINDS as readonly string[]).includes(value);
}

function isOrderProvider(value: unknown): value is MarketplaceOrderProvider {
  return typeof value === 'string' && (ORDER_PROVIDERS as readonly string[]).includes(value);
}

function isOrderTier(value: unknown): value is MarketplaceTier {
  return typeof value === 'string' && (ORDER_TIERS as readonly string[]).includes(value);
}

function money(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

/**
 * Строка БД в DTO. Возвращает null, если строка не проходит проверку схемы:
 * одна битая запись не должна ронять всю книгу, но и притворяться валидной
 * (например, показать несуществующий статус серым) она не должна.
 */
export function adminOrderFromRow(row: OrderRow): AdminOrderRow | null {
  if (!isOrderStatus(row.status) || !isOrderKind(row.kind) || !isOrderProvider(row.provider)) {
    return null;
  }

  return {
    id: row.id,
    accountId: row.account_id || null,
    // Заполняет роут: стор не знает про аккаунты и каталог.
    accountEmail: '',
    accountName: '',
    kind: row.kind,
    skuId: row.sku_id,
    productId: row.product_id || null,
    productTitle: null,
    tier: isOrderTier(row.tier) ? row.tier : null,
    status: row.status,
    amountUsd: money(row.amount_usd),
    discountUsd: money(row.discount_usd),
    currency: row.currency || 'USD',
    provider: row.provider,
    providerRef: row.provider_ref ?? null,
    providerInvoiceUrl: row.provider_invoice_url ?? null,
    providerInvoiceExpiresAt: row.provider_invoice_expires_at ?? null,
    promoCode: row.promo_code ?? null,
    grantExpiresAt: row.grant_expires_at ?? null,
    note: row.note ?? '',
    requestedAt: row.requested_at,
    paidAt: row.paid_at ?? null,
    grantedAt: row.granted_at ?? null,
    closedAt: row.closed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Итоги книги. Считаем по уже прочитанным строкам, а не отдельным SQL:
 * фильтры периода и аккаунта должны совпадать с таблицей до последней записи,
 * иначе шапка врёт относительно списка под ней.
 */
export function summarizeAdminOrders(orders: readonly AdminOrderRow[]): AdminOrderSummary {
  const byStatus = Object.fromEntries(
    ADMIN_ORDER_STATUSES.map((status) => [status, 0]),
  ) as Record<MarketplaceOrderStatus, number>;

  let paidUsd = 0;
  let paidCount = 0;
  let openCount = 0;

  for (const order of orders) {
    byStatus[order.status] += 1;

    if (PAID_STATUSES.includes(order.status)) {
      paidUsd += order.amountUsd;
      paidCount += 1;
    }
    if (OPEN_STATUSES.includes(order.status)) openCount += 1;
  }

  return {
    count: orders.length,
    paidUsd: Math.round(paidUsd * 100) / 100,
    paidCount,
    openCount,
    byStatus,
  };
}

export interface AdminOrdersQuery {
  /** За сколько последних дней (по `created_at`). 0/undefined — всё время. */
  days?: number;
  accountId?: string;
  status?: MarketplaceOrderStatus;
  limit?: number;
}

export interface AdminOrdersResult {
  orders: AdminOrderRow[];
  summary: AdminOrderSummary;
}

/** Нижняя граница периода: полный ISO, потому что `created_at` — timestamptz. */
function sinceIso(days: number | undefined): string | null {
  if (!days || !Number.isFinite(days) || days <= 0) return null;
  return new Date(Date.now() - Math.floor(days) * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Книга заказов для админки. Новые сверху по `created_at`: это единственная
 * дата, которая есть у любого статуса — `paid_at` заполнен только у оплаченных,
 * и сортировка по нему выкинула бы заявки из списка.
 */
export async function listAdminOrders(query: AdminOrdersQuery = {}): Promise<AdminOrdersResult> {
  const limit = Math.min(Math.max(query.limit ?? 500, 1), MAX_ORDERS);

  if (!(await isSupabaseReady())) {
    throw new AdminOrderStoreError(
      'База не настроена — книга заказов `orders` недоступна',
      'NO_STORE',
    );
  }

  const client = serviceClient();
  if (!client) {
    throw new AdminOrderStoreError(
      'База не настроена — книга заказов `orders` недоступна',
      'NO_STORE',
    );
  }

  let request = client
    .from('orders')
    .select(
      'id, account_id, kind, sku_id, product_id, tier, status, amount_usd, discount_usd, ' +
        'currency, provider, provider_ref, provider_invoice_url, provider_invoice_expires_at, ' +
        'promo_code, grant_expires_at, note, requested_at, paid_at, granted_at, closed_at, ' +
        'created_at, updated_at',
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (query.accountId) request = request.eq('account_id', query.accountId);
  if (query.status) request = request.eq('status', query.status);

  const since = sinceIso(query.days);
  if (since) request = request.gte('created_at', since);

  const { data, error } = await request;

  if (error) {
    if (MISSING_TABLE.test(error.message)) {
      throw new AdminOrderStoreError(
        'Таблица orders не создана — примените миграцию 106',
        'MISSING_TABLE',
      );
    }
    throw new Error(`admin orders read failed: ${error.message}`);
  }

  const orders = ((data || []) as unknown as OrderRow[])
    .map(adminOrderFromRow)
    .filter((order): order is AdminOrderRow => order !== null);

  return { orders, summary: summarizeAdminOrders(orders) };
}
