import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import type {
  MarketplaceBundleSnapshotItem,
  MarketplaceOrder,
  MarketplaceOrderProvider,
  MarketplaceOrderStatus,
  MarketplaceTier,
} from './types';

/**
 * Журнал заказов маркетплейса.
 *
 * Один тип на заявку без оплаты и на крипто-покупку: различаются provider и
 * status, а не сущностью. `note` — ключ идемпотентности (адрес счёта BlockBee
 * или request:<uuid>). `grant_expires_at` фиксирует срок до выдачи, чтобы
 * повторный вебхук не продлил доступ второй раз.
 *
 * Деньги здесь не главное: таблица отвечает на вопрос «что человек попросил и
 * что ему выдали», а книга выручки — на вопрос «сколько пришло» (`payments`).
 */

const FILE_PATH =
  process.env.MONO_MARKETPLACE_ORDERS_STORE ||
  join(process.cwd(), 'data', 'marketplace-orders.json');

const MISSING_TABLE = /does not exist|schema cache|Could not find the table/i;

const ORDER_STATUSES: readonly MarketplaceOrderStatus[] = [
  'requested',
  'pending_payment',
  'paid',
  'granted',
  'cancelled',
  'expired',
  'refunded',
];

const OPEN_STATUSES: readonly MarketplaceOrderStatus[] = ['requested', 'pending_payment'];

export class MarketplaceOrderStoreError extends Error {
  readonly code: 'MISSING_TABLE' | 'INVALID';
  constructor(message: string, code: 'MISSING_TABLE' | 'INVALID' = 'INVALID') {
    super(message);
    this.name = 'MarketplaceOrderStoreError';
    this.code = code;
  }
}

interface OrderRow {
  id: string;
  account_id: string;
  product_id: string;
  tier: string;
  status: string;
  provider: string;
  amount_usd: number | string;
  term_days: number | string | null;
  currency: string;
  note: string;
  promo_code?: string | null;
  discount_usd?: number | string | null;
  payment_intent_id: string | null;
  payment_id: string | null;
  provider_payment_id: string | null;
  /** Колонка миграции 103; до неё в строке её просто нет. */
  items_snapshot?: unknown;
  grant_expires_at: string | null;
  requested_at: string;
  paid_at: string | null;
  granted_at: string | null;
  closed_at: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

function isStatus(value: unknown): value is MarketplaceOrderStatus {
  return typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value);
}

function isProvider(value: unknown): value is MarketplaceOrderProvider {
  return value === 'manual' || value === 'blockbee' || value === 'stripe';
}

function isTier(value: unknown): value is MarketplaceTier {
  return value === 'standard' || value === 'mindful' || value === 'super-smart';
}

/**
 * Снимок состава связки из JSONB.
 *
 * Толерантный разбор с одним строгим правилом: снимок либо валиден целиком,
 * либо не читается вовсе. Битый элемент не выбрасывается — иначе заказ с тремя
 * компонентами выдал бы два и остался `granted` без единого сигнала. Лучше
 * уйти в «состав неизвестен»: выдача не начнётся, а платёж попадёт в алерт.
 */
function parseItemsSnapshot(value: unknown): MarketplaceBundleSnapshotItem[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;

  const items: MarketplaceBundleSnapshotItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    const productId = typeof record.productId === 'string' ? record.productId : '';
    const slug = typeof record.slug === 'string' ? record.slug : '';
    const tier = record.tier;
    if (!productId || !slug || !isTier(tier)) return null;

    const name = record.name && typeof record.name === 'object' ? (record.name as Record<string, unknown>) : {};
    items.push({
      productId,
      slug,
      tier,
      position: typeof record.position === 'number' ? record.position : 0,
      name: {
        ru: typeof name.ru === 'string' ? name.ru : slug,
        en: typeof name.en === 'string' ? name.en : slug,
      },
    });
  }

  return items;
}

function orderFromRow(row: OrderRow): MarketplaceOrder | null {
  if (!isStatus(row.status) || !isProvider(row.provider) || !isTier(row.tier)) return null;

  return {
    id: row.id,
    accountId: row.account_id,
    productId: row.product_id,
    tier: row.tier,
    status: row.status,
    provider: row.provider,
    amountUsd: Number(row.amount_usd) || 0,
    termDays: row.term_days === null ? null : Number(row.term_days) || null,
    currency: 'USD',
    note: row.note,
    promoCode: row.promo_code ?? null,
    discountUsd: Number(row.discount_usd) || 0,
    itemsSnapshot: parseItemsSnapshot(row.items_snapshot),
    paymentIntentId: row.payment_intent_id ?? null,
    paymentId: row.payment_id ?? null,
    providerPaymentId: row.provider_payment_id ?? null,
    grantExpiresAt: row.grant_expires_at ?? null,
    requestedAt: row.requested_at,
    paidAt: row.paid_at ?? null,
    grantedAt: row.granted_at ?? null,
    closedAt: row.closed_at ?? null,
    error: row.error ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function orderToRow(order: MarketplaceOrder) {
  const row: Record<string, unknown> = {
    id: order.id,
    account_id: order.accountId,
    product_id: order.productId,
    tier: order.tier,
    status: order.status,
    provider: order.provider,
    amount_usd: order.amountUsd,
    term_days: order.termDays,
    currency: 'USD',
    note: order.note,
    payment_intent_id: order.paymentIntentId,
    payment_id: order.paymentId,
    provider_payment_id: order.providerPaymentId,
    grant_expires_at: order.grantExpiresAt,
    requested_at: order.requestedAt,
    paid_at: order.paidAt,
    granted_at: order.grantedAt,
    closed_at: order.closedAt,
    error: order.error,
    created_at: order.createdAt,
    updated_at: order.updatedAt,
  };

  /*
   * Поля промокода пишем только когда они есть.
   *
   * Миграция 087 может быть ещё не применена на конкретной базе. Безусловная
   * вставка `promo_code` сломала бы ВСЕ заказы (включая заявки без скидки), а
   * условная — только заказ со скидкой, и это честный fail-closed: админ увидит
   * ошибку миграции, а не потеряет каталог.
   */
  if (order.promoCode) row.promo_code = order.promoCode;
  if (order.discountUsd > 0) row.discount_usd = order.discountUsd;

  /*
   * Снимок состава пишется только когда он есть. Безусловная запись
   * `items_snapshot` сломала бы все заказы на базе без 103, а условная — только
   * заказы связок: тот же приём, что у полей промокода.
   */
  if (order.itemsSnapshot && order.itemsSnapshot.length > 0) {
    row.items_snapshot = order.itemsSnapshot;
  }

  return row;
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFileOrders(): MarketplaceOrder[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    // Снимок состава нормализуем и на файловом сторе: битый снимок не должен
    // дать неполную выдачу только потому, что базы нет.
    return (parsed as MarketplaceOrder[]).map((order) => ({
      ...order,
      itemsSnapshot: parseItemsSnapshot(order.itemsSnapshot),
    }));
  } catch (error) {
    console.warn(
      '[marketplace/orders] store is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

function writeFileOrders(orders: MarketplaceOrder[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const temp = `${FILE_PATH}.tmp`;
  writeFileSync(temp, `${JSON.stringify(orders, null, 2)}\n`, 'utf8');
  renameSync(temp, FILE_PATH);
}

function mutateFile<T>(fn: (orders: MarketplaceOrder[]) => T): Promise<T> {
  const next = writeQueue.then(() => {
    const orders = readFileOrders();
    const result = fn(orders);
    writeFileOrders(orders.slice(-5000));
    return result;
  });
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export interface CreateOrderInput {
  accountId: string;
  productId: string;
  tier: MarketplaceTier;
  status: MarketplaceOrderStatus;
  provider: MarketplaceOrderProvider;
  amountUsd: number;
  termDays: number | null;
  currency?: 'USD';
  note?: string;
  promoCode?: string | null;
  discountUsd?: number;
  /** Снимок состава связки; null/undefined — обычная покупка агента. */
  itemsSnapshot?: MarketplaceBundleSnapshotItem[] | null;
}

function openOrderOf(
  orders: readonly MarketplaceOrder[],
  accountId: string,
  productId: string,
  tier: MarketplaceTier,
): MarketplaceOrder | null {
  return (
    orders.find(
      (order) =>
        order.accountId === accountId &&
        order.productId === productId &&
        order.tier === tier &&
        OPEN_STATUSES.includes(order.status),
    ) ?? null
  );
}

/**
 * Создать заявку/заказ. Повторный клик возвращает уже открытый заказ, а не
 * плодит второй: это и есть идемпотентность на уровне пользователя.
 */
export async function createMarketplaceOrder(input: CreateOrderInput): Promise<{
  order: MarketplaceOrder;
  reused: boolean;
}> {
  const now = new Date().toISOString();
  const note = (input.note?.trim() || `agent:${randomUUID()}`).slice(0, 1000);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new MarketplaceOrderStoreError('Supabase не настроен', 'MISSING_TABLE');

    const existing = await client
      .from('marketplace_orders')
      .select('*')
      .eq('account_id', input.accountId)
      .eq('product_id', input.productId)
      .eq('tier', input.tier)
      .in('status', [...OPEN_STATUSES])
      .limit(1);
    if (existing.error && !MISSING_TABLE.test(existing.error.message)) {
      throw new Error(existing.error.message);
    }
    if (existing.error) {
      throw new MarketplaceOrderStoreError(
        'Таблица marketplace_orders не создана — примените миграцию 080',
        'MISSING_TABLE',
      );
    }
    const openRow = Array.isArray(existing.data) ? existing.data[0] : null;
    if (openRow) {
      const order = orderFromRow(openRow as OrderRow);
      if (order) return { order, reused: true };
    }

    const order: MarketplaceOrder = {
      id: randomUUID(),
      accountId: input.accountId,
      productId: input.productId,
      tier: input.tier,
      status: input.status,
      provider: input.provider,
      amountUsd: Math.round(input.amountUsd * 100) / 100,
      termDays: input.termDays,
      currency: 'USD',
      note,
      promoCode: input.promoCode ?? null,
      discountUsd: input.discountUsd ?? 0,
      itemsSnapshot: input.itemsSnapshot ?? null,
      paymentIntentId: null,
      paymentId: null,
      providerPaymentId: null,
      grantExpiresAt: null,
      requestedAt: now,
      paidAt: null,
      grantedAt: null,
      closedAt: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    const { data, error } = await client
      .from('marketplace_orders')
      .insert(orderToRow(order))
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        const found = await findOrderByNote(note);
        if (found) return { order: found, reused: true };
        const opened = await findOpenOrder(input.accountId, input.productId, input.tier);
        if (opened) return { order: opened, reused: true };
      }
      throw new Error(`marketplace order insert failed: ${error.message}`);
    }

    const mapped = orderFromRow(data as OrderRow);
    if (!mapped) throw new MarketplaceOrderStoreError('marketplace order insert returned an invalid row');
    return { order: mapped, reused: false };
  }

  return mutateFile((orders) => {
    const existing = orders.find((order) => order.note === note) ?? openOrderOf(orders, input.accountId, input.productId, input.tier);
    if (existing) return { order: existing, reused: true };

    const order: MarketplaceOrder = {
      id: randomUUID(),
      accountId: input.accountId,
      productId: input.productId,
      tier: input.tier,
      status: input.status,
      provider: input.provider,
      amountUsd: Math.round(input.amountUsd * 100) / 100,
      termDays: input.termDays,
      currency: 'USD',
      note,
      promoCode: input.promoCode ?? null,
      discountUsd: input.discountUsd ?? 0,
      itemsSnapshot: input.itemsSnapshot ?? null,
      paymentIntentId: null,
      paymentId: null,
      providerPaymentId: null,
      grantExpiresAt: null,
      requestedAt: now,
      paidAt: null,
      grantedAt: null,
      closedAt: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    orders.push(order);
    return { order, reused: false };
  });
}

export async function findOrderById(id: string): Promise<MarketplaceOrder | null> {
  if (!id) return null;
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client.from('marketplace_orders').select('*').eq('id', id).maybeSingle();
    if (error) {
      if (MISSING_TABLE.test(error.message)) return null;
      throw new Error(error.message);
    }
    return data ? orderFromRow(data as OrderRow) : null;
  }
  return readFileOrders().find((order) => order.id === id) ?? null;
}

export async function findOrderByNote(note: string): Promise<MarketplaceOrder | null> {
  const trimmed = note.trim().slice(0, 1000);
  if (!trimmed) return null;
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('marketplace_orders')
      .select('*')
      .eq('note', trimmed)
      .maybeSingle();
    if (error) {
      if (MISSING_TABLE.test(error.message)) return null;
      throw new Error(error.message);
    }
    return data ? orderFromRow(data as OrderRow) : null;
  }
  return readFileOrders().find((order) => order.note === trimmed) ?? null;
}

export async function findOpenOrder(
  accountId: string,
  productId: string,
  tier: MarketplaceTier,
): Promise<MarketplaceOrder | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('marketplace_orders')
      .select('*')
      .eq('account_id', accountId)
      .eq('product_id', productId)
      .eq('tier', tier)
      .in('status', [...OPEN_STATUSES])
      .limit(1);
    if (error) {
      if (MISSING_TABLE.test(error.message)) return null;
      throw new Error(error.message);
    }
    const row = Array.isArray(data) ? data[0] : null;
    return row ? orderFromRow(row as OrderRow) : null;
  }
  return openOrderOf(readFileOrders(), accountId, productId, tier);
}

export async function listMarketplaceOrders(options: {
  accountId?: string;
  status?: MarketplaceOrderStatus;
  limit?: number;
} = {}): Promise<MarketplaceOrder[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('marketplace_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (options.accountId) query = query.eq('account_id', options.accountId);
    if (options.status) query = query.eq('status', options.status);
    const { data, error } = await query;
    if (error) {
      if (MISSING_TABLE.test(error.message)) return [];
      throw new Error(error.message);
    }
    return ((data || []) as OrderRow[])
      .map(orderFromRow)
      .filter((order): order is MarketplaceOrder => order !== null);
  }

  return readFileOrders()
    .filter((order) => !options.accountId || order.accountId === options.accountId)
    .filter((order) => !options.status || order.status === options.status)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, limit);
}

/**
 * Сколько раз аккаунт уже применил промокод.
 *
 * Считаем только «живые» заказы: отменённый или возвращённый не должен съедать
 * лимит кампании. На файловом сторе это чтение 500 строк — для аккаунта с
 * десятком покупок дешевле любой отдельной таблицы.
 */
export async function countOrdersWithPromo(accountId: string, promoCode: string): Promise<number> {
  const code = promoCode.trim().toUpperCase();
  if (!accountId || !code) return 0;

  const orders = await listMarketplaceOrders({ accountId, limit: 500 });
  return orders.filter(
    (order) =>
      order.promoCode === code &&
      order.status !== 'cancelled' &&
      order.status !== 'refunded' &&
      order.status !== 'expired',
  ).length;
}

export interface UpdateOrderPatch {
  status?: MarketplaceOrderStatus;
  provider?: MarketplaceOrderProvider;
  paymentIntentId?: string | null;
  paymentId?: string | null;
  providerPaymentId?: string | null;
  paidAt?: string | null;
  grantedAt?: string | null;
  closedAt?: string | null;
  grantExpiresAt?: string | null;
  error?: string | null;
  amountUsd?: number;
  termDays?: number | null;
  promoCode?: string | null;
  discountUsd?: number;
  note?: string;
  /** Ручная выдача связки без снимка: состав фиксируется в момент выдачи. */
  itemsSnapshot?: MarketplaceBundleSnapshotItem[] | null;
}

export async function updateMarketplaceOrder(
  id: string,
  patch: UpdateOrderPatch,
): Promise<MarketplaceOrder | null> {
  const updatedAt = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const row: Record<string, unknown> = { updated_at: updatedAt };
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.provider !== undefined) row.provider = patch.provider;
    if (patch.paymentIntentId !== undefined) row.payment_intent_id = patch.paymentIntentId;
    if (patch.paymentId !== undefined) row.payment_id = patch.paymentId;
    if (patch.providerPaymentId !== undefined) row.provider_payment_id = patch.providerPaymentId;
    if (patch.paidAt !== undefined) row.paid_at = patch.paidAt;
    if (patch.grantedAt !== undefined) row.granted_at = patch.grantedAt;
    if (patch.closedAt !== undefined) row.closed_at = patch.closedAt;
    if (patch.grantExpiresAt !== undefined) row.grant_expires_at = patch.grantExpiresAt;
    if (patch.error !== undefined) row.error = patch.error;
    if (patch.amountUsd !== undefined) row.amount_usd = patch.amountUsd;
    if (patch.termDays !== undefined) row.term_days = patch.termDays;
    if (patch.promoCode !== undefined) row.promo_code = patch.promoCode;
    if (patch.discountUsd !== undefined) row.discount_usd = patch.discountUsd;
    if (patch.note !== undefined) row.note = patch.note;
    if (patch.itemsSnapshot !== undefined) row.items_snapshot = patch.itemsSnapshot;

    const { data, error } = await client
      .from('marketplace_orders')
      .update(row)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`marketplace order update failed: ${error.message}`);
    return data ? orderFromRow(data as OrderRow) : null;
  }

  return mutateFile((orders) => {
    const order = orders.find((item) => item.id === id);
    if (!order) return null;
    if (patch.status !== undefined) order.status = patch.status;
    if (patch.provider !== undefined) order.provider = patch.provider;
    if (patch.paymentIntentId !== undefined) order.paymentIntentId = patch.paymentIntentId;
    if (patch.paymentId !== undefined) order.paymentId = patch.paymentId;
    if (patch.providerPaymentId !== undefined) order.providerPaymentId = patch.providerPaymentId;
    if (patch.paidAt !== undefined) order.paidAt = patch.paidAt;
    if (patch.grantedAt !== undefined) order.grantedAt = patch.grantedAt;
    if (patch.closedAt !== undefined) order.closedAt = patch.closedAt;
    if (patch.grantExpiresAt !== undefined) order.grantExpiresAt = patch.grantExpiresAt;
    if (patch.error !== undefined) order.error = patch.error;
    if (patch.amountUsd !== undefined) order.amountUsd = patch.amountUsd;
    if (patch.termDays !== undefined) order.termDays = patch.termDays;
    if (patch.promoCode !== undefined) order.promoCode = patch.promoCode;
    if (patch.discountUsd !== undefined) order.discountUsd = patch.discountUsd;
    if (patch.note !== undefined) order.note = patch.note;
    if (patch.itemsSnapshot !== undefined) order.itemsSnapshot = patch.itemsSnapshot;
    order.updatedAt = updatedAt;
    return order;
  });
}

/**
 * Зафиксировать срок выдачи до записи доступа.
 *
 * Первый победитель: если `grant_expires_at` уже стоит, возвращаем его, а не
 * прибавляем ещё один период. Это закрывает окно падения между выдачей и
 * `granted` при повторном вебхуке.
 */
export async function claimGrantExpiry(
  id: string,
  expiresAt: string | null,
): Promise<string | null> {
  const order = await findOrderById(id);
  if (!order) throw new MarketplaceOrderStoreError('Заказ не найден');
  if (order.grantExpiresAt) return order.grantExpiresAt;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');
    const { data, error } = await client
      .from('marketplace_orders')
      .update({ grant_expires_at: expiresAt, updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('grant_expires_at', null)
      .select('grant_expires_at')
      .maybeSingle();
    if (error) throw new Error(`marketplace grant expiry failed: ${error.message}`);
    if (data && typeof (data as { grant_expires_at?: unknown }).grant_expires_at === 'string') {
      return (data as { grant_expires_at: string }).grant_expires_at;
    }
    const fresh = await findOrderById(id);
    return fresh?.grantExpiresAt ?? expiresAt;
  }

  return mutateFile((orders) => {
    const found = orders.find((item) => item.id === id);
    if (!found) throw new MarketplaceOrderStoreError('Заказ не найден');
    if (!found.grantExpiresAt) {
      found.grantExpiresAt = expiresAt;
      found.updatedAt = new Date().toISOString();
    }
    return found.grantExpiresAt;
  });
}

/* -------------------------------------------------------------------------- */
/* Захват счёта: один платёж на заказ                                          */
/* -------------------------------------------------------------------------- */

/**
 * Сколько живёт захват счёта.
 *
 * Между «решили выставить счёт» и «сохранили интент» есть окно с сетевыми
 * вызовами. Если процесс умер внутри него, заказ нельзя оставить вечно
 * занятым: через этот срок следующий запрос имеет право забрать его себе.
 * Две минуты — заведомо больше, чем адрес BlockBee + запись интента.
 */
export const INVOICE_CLAIM_LEASE_MS = 120_000;

function hasIssuedInvoice(order: MarketplaceOrder): boolean {
  return Boolean(order.paymentIntentId || order.providerPaymentId);
}

/**
 * Захватить право выставить счёт по заказу.
 *
 * Зачем: адрес BlockBee и подписанный токен создаются до записи
 * `payment_intent_id`. Два одновременных `pay` по одному заказу раньше оба
 * видели пустой интент, оба создавали адрес и оба записывались — в итоге два
 * оплачиваемых адреса на один заказ, то есть двойное списание.
 *
 * Теперь выигрывает ровно один: `requested → pending_payment` атомарно.
 * Проигравший получает `null` и идёт по пути переиспользования или ошибки.
 * Провайдер вызывается ТОЛЬКО после успешного захвата.
 *
 * `pending_payment` без интента и без reference — это брошенная попытка: после
 * lease её можно забрать. Иначе «застрявший» заказ нельзя было бы оплатить
 * никогда.
 */
export async function claimInvoiceStart(orderId: string): Promise<MarketplaceOrder | null> {
  const nowIso = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new MarketplaceOrderStoreError('Supabase не настроен', 'MISSING_TABLE');

    const first = await client
      .from('marketplace_orders')
      .update({ status: 'pending_payment', updated_at: nowIso })
      .eq('id', orderId)
      .eq('status', 'requested')
      .is('payment_intent_id', null)
      .is('provider_payment_id', null)
      .select('*')
      .maybeSingle();

    if (first.error) {
      if (MISSING_TABLE.test(first.error.message)) {
        throw new MarketplaceOrderStoreError('Таблица marketplace_orders не создана', 'MISSING_TABLE');
      }
      throw new Error(`marketplace invoice claim failed: ${first.error.message}`);
    }
    if (first.data) return orderFromRow(first.data as OrderRow);

    const staleCutoff = new Date(Date.now() - INVOICE_CLAIM_LEASE_MS).toISOString();
    const second = await client
      .from('marketplace_orders')
      .update({ status: 'pending_payment', updated_at: nowIso })
      .eq('id', orderId)
      .eq('status', 'pending_payment')
      .is('payment_intent_id', null)
      .is('provider_payment_id', null)
      .lt('updated_at', staleCutoff)
      .select('*')
      .maybeSingle();

    if (second.error) {
      throw new Error(`marketplace invoice takeover failed: ${second.error.message}`);
    }
    return second.data ? orderFromRow(second.data as OrderRow) : null;
  }

  return mutateFile((orders) => {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return null;
    if (hasIssuedInvoice(order)) return null;

    if (order.status === 'requested') {
      order.status = 'pending_payment';
      order.updatedAt = nowIso;
      return order;
    }

    const updatedAt = Date.parse(order.updatedAt);
    const stale =
      order.status === 'pending_payment' &&
      (!Number.isFinite(updatedAt) || Date.now() - updatedAt > INVOICE_CLAIM_LEASE_MS);

    if (!stale) return null;
    order.updatedAt = nowIso;
    return order;
  });
}

/**
 * Отпустить захват, если счёт так и не появился.
 *
 * Вызывается при сбое провайдера: клиент должен иметь возможность нажать
 * «Оплатить» ещё раз сразу, а не ждать две минуты lease. Ничего не делает,
 * если интент уже записан — чужой счёт не трогаем.
 */
export async function releaseInvoiceClaim(orderId: string): Promise<void> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return;
    await client
      .from('marketplace_orders')
      .update({ status: 'requested', updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('status', 'pending_payment')
      .is('payment_intent_id', null)
      .is('provider_payment_id', null)
      .then(() => undefined, () => undefined);
    return;
  }

  await mutateFile((orders) => {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return null;
    if (order.status !== 'pending_payment' || hasIssuedInvoice(order)) return null;
    order.status = 'requested';
    order.updatedAt = new Date().toISOString();
    return order;
  });
}

export interface AttachInvoicePatch {
  /**
   * null — интент не сохранился (например, база интентов недоступна). Адрес всё
   * равно выдан, и подписанный токен несёт orderId/productId/amount, поэтому
   * вебхук выдаст доступ. Захват в этом случае защищает только lease.
   */
  paymentIntentId: string | null;
  provider: MarketplaceOrderProvider;
  amountUsd: number;
  promoCode?: string | null;
  discountUsd?: number;
  termDays?: number | null;
}

/**
 * Отпустить мёртвый счёт: интент истёк или его сумма больше не соответствует
 * заказу.
 *
 * Без этого заказ навсегда остаётся в `pending_payment` с `payment_intent_id`:
 * переиспользовать интент нельзя, а claim требует пустой `payment_intent_id`.
 * Клиент получает вечный 409, банк по тому же заказу закрыт конфликтом метода,
 * а новый заказ не создать — POST /orders переиспользует открытый.
 *
 * Возвращаем заказ в `requested`, чтобы следующий вызов выставил новый счёт.
 * `expectedIntentId` — защита от гонки: чужой свежий интент не снимаем.
 */
export async function releaseDeadInvoice(orderId: string, expectedIntentId: string): Promise<void> {
  const nowIso = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return;
    await client
      .from('marketplace_orders')
      .update({ status: 'requested', payment_intent_id: null, updated_at: nowIso })
      .eq('id', orderId)
      .eq('payment_intent_id', expectedIntentId)
      .then(() => undefined, () => undefined);
    return;
  }

  await mutateFile((orders) => {
    const order = orders.find((item) => item.id === orderId);
    if (!order || order.paymentIntentId !== expectedIntentId) return null;
    order.status = 'requested';
    order.paymentIntentId = null;
    order.updatedAt = nowIso;
    return order;
  });
}

/**
 * Записать интент в заказ после успешного захвата.
 *
 * Условие `payment_intent_id is null` сохраняется и здесь: если параллельный
 * процесс успел записать свой интент (ручной retry, гонка после lease), мы
 * возвращаем null, а не перезаписываем чужой адрес. Перезапись означала бы, что
 * клиент видит адрес, о котором интент ничего не знает.
 */
export async function attachInvoice(
  orderId: string,
  patch: AttachInvoicePatch,
): Promise<MarketplaceOrder | null> {
  const updatedAt = new Date().toISOString();
  const promoFields = patch.promoCode ? { promo_code: patch.promoCode, discount_usd: patch.discountUsd ?? 0 } : {};

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('marketplace_orders')
      .update({
        status: 'pending_payment',
        provider: patch.provider,
        amount_usd: patch.amountUsd,
        payment_intent_id: patch.paymentIntentId,
        ...(patch.termDays !== undefined ? { term_days: patch.termDays } : {}),
        ...promoFields,
        updated_at: updatedAt,
      })
      .eq('id', orderId)
      .is('payment_intent_id', null)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`marketplace invoice attach failed: ${error.message}`);
    return data ? orderFromRow(data as OrderRow) : null;
  }

  return mutateFile((orders) => {
    const order = orders.find((item) => item.id === orderId);
    if (!order || order.paymentIntentId) return null;
    order.status = 'pending_payment';
    order.provider = patch.provider;
    order.amountUsd = patch.amountUsd;
    order.paymentIntentId = patch.paymentIntentId;
    if (patch.termDays !== undefined) order.termDays = patch.termDays;
    if (patch.promoCode) {
      order.promoCode = patch.promoCode;
      order.discountUsd = patch.discountUsd ?? 0;
    }
    order.updatedAt = updatedAt;
    return order;
  });
}
