import { randomUUID } from 'node:crypto';

import { serviceClient } from '@/lib/store/supabase';

import type {
  MarketplaceBundleSnapshotItem,
  MarketplaceOrder,
  MarketplaceOrderKind,
  MarketplaceOrderProvider,
  MarketplaceOrderStatus,
  MarketplaceTier,
} from './types';

/**
 * Единственная книга заказов (`orders`, миграция 106).
 *
 * После Большого взрыва старых книг больше нет:
 *   • `marketplace_orders` — заменена этой таблицей;
 *   • `payments` / `payment_intents` — деньги и адрес провайдера живут в самой
 *     `orders` (`amount_usd`, `provider`, `provider_ref`, `provider_invoice_*`);
 *   • `intelligence_purchases` и `aeo_checkout_sessions` удалены.
 *
 * Файлового fallback здесь нет намеренно. Раньше JSON-стор спасал локальную
 * разработку, но после перехода на единый `orders` он стал бы вторым источником
 * правды о деньгах: заказ «оплачен» в файле и «не оплачен» в базе. Нет базы —
 * нет заказа (fail closed), как и в гейте запуска.
 *
 * `grant_expires_at` фиксируется ДО выдачи доступа: повторный вебхук видит
 * зафиксированный срок и не продлевает его второй раз.
 */

const MISSING_TABLE = /does not exist|schema cache|Could not find the table/i;

const ORDER_STATUSES: readonly MarketplaceOrderStatus[] = [
  'requested',
  'pending_payment',
  'paid',
  'granted',
  'fulfilled',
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
  kind: string;
  sku_id: string;
  product_id: string;
  tier: string | null;
  status: string;
  amount_usd: number | string;
  discount_usd: number | string | null;
  currency: string;
  provider: string;
  provider_ref: string | null;
  provider_invoice_url: string | null;
  provider_invoice_expires_at: string | null;
  note: string;
  site_url: string | null;
  idempotency_key: string | null;
  items_snapshot?: unknown;
  bundle_product_id: string | null;
  promo_code: string | null;
  grant_expires_at: string | null;
  requested_at: string;
  paid_at: string | null;
  granted_at: string | null;
  closed_at: string | null;
  error: string | null;
  source: string;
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

function isKind(value: unknown): value is MarketplaceOrderKind {
  return (
    value === 'subscription' ||
    value === 'agent' ||
    value === 'bundle' ||
    value === 'service'
  );
}

/**
 * Снимок состава связки из JSONB.
 *
 * Снимок либо валиден целиком, либо не читается вовсе: битый элемент не
 * выбрасывается, иначе заказ с тремя компонентами выдал бы два и остался
 * `granted` без сигнала.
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

/** Срок в днях для DTO: считается из зафиксированного `grant_expires_at`. */
function termDaysFromRow(row: OrderRow): number | null {
  if (!row.grant_expires_at) return null;
  const start = Date.parse(row.requested_at);
  const end = Date.parse(row.grant_expires_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.max(1, Math.round((end - start) / 86_400_000));
}

function orderFromRow(row: OrderRow): MarketplaceOrder | null {
  if (!isStatus(row.status) || !isProvider(row.provider) || !isTier(row.tier)) return null;

  return {
    id: row.id,
    accountId: row.account_id,
    productId: row.product_id,
    kind: isKind(row.kind) ? row.kind : undefined,
    skuId: row.sku_id,
    tier: row.tier,
    status: row.status,
    provider: row.provider,
    amountUsd: Number(row.amount_usd) || 0,
    termDays: termDaysFromRow(row),
    currency: 'USD',
    note: row.note,
    siteUrl: row.site_url ?? null,
    promoCode: row.promo_code ?? null,
    discountUsd: Number(row.discount_usd) || 0,
    itemsSnapshot: parseItemsSnapshot(row.items_snapshot),
    providerRef: row.provider_ref ?? null,
    providerInvoiceUrl: row.provider_invoice_url ?? null,
    providerInvoiceExpiresAt: row.provider_invoice_expires_at ?? null,
    // Легаси-поля DTO: таблиц payment_intents/payments больше нет. Оставляем
    // поля, чтобы UI Шага 3 не менял контракт; значения всегда null.
    paymentIntentId: null,
    paymentId: null,
    providerPaymentId: row.provider_ref ?? null,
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

function clientOrThrow() {
  const client = serviceClient();
  if (!client) {
    throw new MarketplaceOrderStoreError(
      'Supabase не настроен — заказы доступны только с базой',
      'MISSING_TABLE',
    );
  }
  return client;
}

function mapError(error: { message: string }): never {
  if (MISSING_TABLE.test(error.message)) {
    throw new MarketplaceOrderStoreError(
      'Таблица orders не создана — примените миграцию 106',
      'MISSING_TABLE',
    );
  }
  throw new Error(`marketplace orders: ${error.message}`);
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

async function productMeta(productId: string): Promise<{ slug: string; kind: string } | null> {
  const client = clientOrThrow();
  const { data, error } = await client
    .from('marketplace_products')
    .select('slug, kind')
    .eq('id', productId)
    .maybeSingle();
  if (error) {
    if (MISSING_TABLE.test(error.message)) return null;
    throw new Error(`marketplace product meta failed: ${error.message}`);
  }
  return data ? { slug: String(data.slug), kind: String(data.kind) } : null;
}

function kindForProduct(kind: string): MarketplaceOrderKind {
  if (kind === 'subscription') return 'subscription';
  if (kind === 'bundle') return 'bundle';
  if (kind === 'service') return 'service';
  return 'agent';
}

export interface CreateOrderInput {
  accountId: string;
  productId: string;
  /** Явный тип заказа; без него выводится из `marketplace_products.kind`. */
  kind?: MarketplaceOrderKind;
  /** Явный SKU; без него берётся slug товара. */
  skuId?: string;
  tier: MarketplaceTier;
  status: MarketplaceOrderStatus;
  provider: MarketplaceOrderProvider;
  amountUsd: number;
  termDays: number | null;
  /**
   * Сайт, который клиент сканировал (разовый AEO-отчёт). Хранится отдельно от
   * `note`: `note` — UNIQUE-ключ идемпотентности, URL в нём склеил бы заказы.
   */
  siteUrl?: string | null;
  currency?: 'USD';
  note?: string;
  promoCode?: string | null;
  discountUsd?: number;
  /** Снимок состава связки; null/undefined — обычная покупка агента. */
  itemsSnapshot?: MarketplaceBundleSnapshotItem[] | null;
  bundleProductId?: string | null;
  idempotencyKey?: string | null;
  source?: 'web' | 'cabinet' | 'admin' | 'webhook' | 'cron';
}

/**
 * Создать заявку/заказ. Повторный клик возвращает уже открытый заказ, а не
 * плодит второй: это и есть идемпотентность на уровне пользователя.
 *
 * `grant_expires_at` здесь предварительный (now + termDays). Выдача может
 * сдвинуть его вперёд для продления, но `claimGrantExpiry` не даст переписать
 * уже зафиксированный срок.
 */
export async function createMarketplaceOrder(input: CreateOrderInput): Promise<{
  order: MarketplaceOrder;
  reused: boolean;
}> {
  const client = clientOrThrow();
  const now = new Date();
  const nowIso = now.toISOString();
  const note = (input.note?.trim() || `request:${randomUUID()}`).slice(0, 1000);

  const meta = await productMeta(input.productId);
  const kind = input.kind ?? (meta ? kindForProduct(meta.kind) : 'agent');
  const skuId = input.skuId ?? meta?.slug ?? input.productId;
  const termDays = input.termDays;
  const grantExpiresAt = termDays === null
    ? null
    : new Date(now.getTime() + termDays * 86_400_000).toISOString();

  const existing = await client
    .from('orders')
    .select('*')
    .eq('account_id', input.accountId)
    .eq('product_id', input.productId)
    .eq('tier', input.tier)
    .in('status', [...OPEN_STATUSES])
    .limit(1);

  if (existing.error) {
    if (MISSING_TABLE.test(existing.error.message)) {
      throw new MarketplaceOrderStoreError(
        'Таблица orders не создана — примените миграцию 106',
        'MISSING_TABLE',
      );
    }
    throw new Error(`marketplace order lookup failed: ${existing.error.message}`);
  }

  const openRow = Array.isArray(existing.data) ? existing.data[0] : null;
  if (openRow) {
    const order = orderFromRow(openRow as OrderRow);
    if (order) {
      /*
       * Открытый заказ переиспользуем, но сайт не теряем: клиент мог сначала
       * открыть checkout без скана, а затем отсканировать сайт и нажать
       * «Купить» ещё раз. Заполняем только пустое поле — оплаченный/выданный
       * заказ с уже сохранённым сайтом не переписываем.
       */
      if (input.siteUrl && !order.siteUrl) {
        const updated = await updateMarketplaceOrder(order.id, { siteUrl: input.siteUrl });
        if (updated) return { order: updated, reused: true };
      }
      return { order, reused: true };
    }
  }

  const row: Record<string, unknown> = {
    id: randomUUID(),
    account_id: input.accountId,
    kind,
    sku_id: skuId,
    product_id: input.productId,
    tier: input.tier,
    status: input.status,
    amount_usd: roundMoney(input.amountUsd),
    discount_usd: roundMoney(input.discountUsd ?? 0),
    currency: 'USD',
    provider: input.provider,
    provider_ref: null,
    provider_invoice_url: null,
    provider_invoice_expires_at: null,
    note,
    site_url: input.siteUrl ?? null,
    idempotency_key: input.idempotencyKey ?? null,
    items_snapshot: input.itemsSnapshot ?? null,
    bundle_product_id: input.bundleProductId ?? null,
    promo_code: input.promoCode ?? null,
    grant_expires_at: grantExpiresAt,
    requested_at: nowIso,
    paid_at: null,
    granted_at: null,
    closed_at: null,
    error: null,
    source: input.source ?? 'web',
    created_at: nowIso,
    updated_at: nowIso,
  };

  const { data, error } = await client.from('orders').insert(row).select('*').single();

  if (error) {
    if (error.code === '23505') {
      const found = await findOrderByNote(note, input.accountId);
      if (found) return { order: found, reused: true };
      const opened = await findOpenOrder(input.accountId, input.productId, input.tier);
      if (opened) return { order: opened, reused: true };
    }
    mapError(error);
  }

  const mapped = orderFromRow(data as OrderRow);
  if (!mapped) throw new MarketplaceOrderStoreError('orders insert returned an invalid row');
  return { order: mapped, reused: false };
}

export async function findOrderById(id: string): Promise<MarketplaceOrder | null> {
  const client = clientOrThrow();
  const { data, error } = await client.from('orders').select('*').eq('id', id).maybeSingle();
  if (error) mapError(error);
  return data ? orderFromRow(data as OrderRow) : null;
}

/**
 * Заказ по `note` — ключу идемпотентности.
 *
 * `note` приходит от клиента, поэтому искать только по нему нельзя: при
 * коллизии вернулся бы чужой заказ (id, сумма, статус). `accountId` сужает
 * выборку до владельца.
 */
export async function findOrderByNote(
  note: string,
  accountId?: string,
): Promise<MarketplaceOrder | null> {
  const trimmed = note.trim();
  if (!trimmed) return null;
  const client = clientOrThrow();
  const base = client.from('orders').select('*').eq('note', trimmed);
  const { data, error } = await (accountId ? base.eq('account_id', accountId) : base).maybeSingle();
  if (error) mapError(error);
  return data ? orderFromRow(data as OrderRow) : null;
}

export async function findOpenOrder(
  accountId: string,
  productId: string,
  tier: MarketplaceTier,
): Promise<MarketplaceOrder | null> {
  const client = clientOrThrow();
  const { data, error } = await client
    .from('orders')
    .select('*')
    .eq('account_id', accountId)
    .eq('product_id', productId)
    .eq('tier', tier)
    .in('status', [...OPEN_STATUSES])
    .limit(1);
  if (error) mapError(error);
  const row = Array.isArray(data) ? data[0] : null;
  return row ? orderFromRow(row as OrderRow) : null;
}

export async function listMarketplaceOrders(options: {
  accountId?: string;
  status?: MarketplaceOrderStatus;
  limit?: number;
} = {}): Promise<MarketplaceOrder[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const client = clientOrThrow();

  let query = client
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (options.accountId) query = query.eq('account_id', options.accountId);
  if (options.status) query = query.eq('status', options.status);

  const { data, error } = await query;
  if (error) {
    if (MISSING_TABLE.test(error.message)) return [];
    throw new Error(`marketplace orders list failed: ${error.message}`);
  }

  return ((data || []) as OrderRow[])
    .map(orderFromRow)
    .filter((order): order is MarketplaceOrder => order !== null);
}

/**
 * Сколько раз аккаунт уже применил промокод.
 *
 * Считаем только «живые» заказы: отменённый или возвращённый не должен съедать
 * лимит кампании.
 */
export async function countOrdersWithPromo(accountId: string, promoCode: string): Promise<number> {
  const code = promoCode.trim().toUpperCase();
  if (!accountId || !code) return 0;

  const client = clientOrThrow();
  const { count, error } = await client
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .eq('promo_code', code)
    .not('status', 'in', '(cancelled,refunded,expired)');

  if (error) {
    if (MISSING_TABLE.test(error.message)) return 0;
    throw new Error(`marketplace promo count failed: ${error.message}`);
  }
  return typeof count === 'number' ? count : 0;
}

export interface UpdateOrderPatch {
  status?: MarketplaceOrderStatus;
  provider?: MarketplaceOrderProvider;
  providerRef?: string | null;
  providerInvoiceUrl?: string | null;
  providerInvoiceExpiresAt?: string | null;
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
  /** Сайт для разового AEO-отчёта; заполняется один раз и не перезаписывается. */
  siteUrl?: string | null;
  /** Ручная выдача связки без снимка: состав фиксируется в момент выдачи. */
  itemsSnapshot?: MarketplaceBundleSnapshotItem[] | null;
  /** Легаси-поля: игнорируются, таблиц payment_intents/payments больше нет. */
  paymentIntentId?: string | null;
  paymentId?: string | null;
  providerPaymentId?: string | null;
}

export async function updateMarketplaceOrder(
  id: string,
  patch: UpdateOrderPatch,
): Promise<MarketplaceOrder | null> {
  const client = clientOrThrow();
  const updatedAt = new Date().toISOString();
  const row: Record<string, unknown> = { updated_at: updatedAt };

  if (patch.status !== undefined) row.status = patch.status;
  if (patch.provider !== undefined) row.provider = patch.provider;
  if (patch.providerRef !== undefined) row.provider_ref = patch.providerRef;
  if (patch.providerInvoiceUrl !== undefined) row.provider_invoice_url = patch.providerInvoiceUrl;
  if (patch.providerInvoiceExpiresAt !== undefined) {
    row.provider_invoice_expires_at = patch.providerInvoiceExpiresAt;
  }
  if (patch.paidAt !== undefined) row.paid_at = patch.paidAt;
  if (patch.grantedAt !== undefined) row.granted_at = patch.grantedAt;
  if (patch.closedAt !== undefined) row.closed_at = patch.closedAt;
  if (patch.grantExpiresAt !== undefined) row.grant_expires_at = patch.grantExpiresAt;
  if (patch.error !== undefined) row.error = patch.error;
  if (patch.amountUsd !== undefined) row.amount_usd = roundMoney(patch.amountUsd);
  if (patch.promoCode !== undefined) row.promo_code = patch.promoCode;
  if (patch.discountUsd !== undefined) row.discount_usd = roundMoney(patch.discountUsd);
  if (patch.note !== undefined) row.note = patch.note;
  if (patch.siteUrl !== undefined) row.site_url = patch.siteUrl;
  if (patch.itemsSnapshot !== undefined) row.items_snapshot = patch.itemsSnapshot;

  if (patch.termDays !== undefined) {
    row.grant_expires_at = patch.termDays === null
      ? null
      : new Date(Date.now() + patch.termDays * 86_400_000).toISOString();
  }

  const { data, error } = await client
    .from('orders')
    .update(row)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) mapError(error);
  return data ? orderFromRow(data as OrderRow) : null;
}

/**
 * Зафиксировать срок до выдачи. Возвращает уже зафиксированный срок, если он
 * есть: повторный вебхук не должен продлевать доступ второй раз.
 */
export async function claimGrantExpiry(
  orderId: string,
  intendedExpiresAt: string | null,
): Promise<string | null> {
  const client = clientOrThrow();

  const { data, error } = await client
    .from('orders')
    .update({ grant_expires_at: intendedExpiresAt, updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .is('grant_expires_at', null)
    .select('grant_expires_at')
    .maybeSingle();

  if (error) mapError(error);
  if (data) return (data.grant_expires_at as string | null) ?? null;

  const current = await client
    .from('orders')
    .select('grant_expires_at')
    .eq('id', orderId)
    .maybeSingle();
  if (current.error) mapError(current.error);
  return (current.data?.grant_expires_at as string | null) ?? null;
}

export interface AttachInvoicePatch {
  provider: MarketplaceOrderProvider;
  providerRef?: string | null;
  providerInvoiceUrl?: string | null;
  providerInvoiceExpiresAt?: string | null;
  amountUsd: number;
  promoCode?: string | null;
  discountUsd?: number;
  termDays?: number | null;
  /** Легаси-поле старого checkout: после 105 игнорируется. */
  paymentIntentId?: string | null;
}

/**
 * Записать счёт в заказ. Идемпотентность держит `orders.note` + unique
 * `(provider, provider_ref)`: два параллельных `pay` не создадут два адреса.
 */
export async function attachInvoice(
  orderId: string,
  patch: AttachInvoicePatch,
): Promise<MarketplaceOrder | null> {
  const client = clientOrThrow();
  const now = new Date().toISOString();

  /*
   * CAS по пустому `provider_ref`: два параллельных `pay` не должны записать
   * два адреса. Если сосед выиграл — вернём null, а checkout прочитает его счёт.
   */
  const { data, error } = await client
    .from('orders')
    .update({
      status: 'pending_payment',
      provider: patch.provider,
      provider_ref: patch.providerRef ?? null,
      provider_invoice_url: patch.providerInvoiceUrl ?? null,
      provider_invoice_expires_at: patch.providerInvoiceExpiresAt ?? null,
      amount_usd: roundMoney(patch.amountUsd),
      promo_code: patch.promoCode ?? null,
      discount_usd: roundMoney(patch.discountUsd ?? 0),
      ...(patch.termDays !== undefined
        ? {
            grant_expires_at:
              patch.termDays === null
                ? null
                : new Date(Date.now() + patch.termDays * 86_400_000).toISOString(),
          }
        : {}),
      updated_at: now,
    })
    .eq('id', orderId)
    .is('provider_ref', null)
    .select('*')
    .maybeSingle();

  if (error) mapError(error);
  return data ? orderFromRow(data as OrderRow) : null;
}

/**
 * Перевыставить истёкший счёт.
 *
 * CAS по `provider_ref`: заменяем адрес только у того счёта, который истёк.
 * Параллельный `pay`, успевший записать свежий адрес, выигрывает — второй
 * вызов получит `null` и покажет уже существующий счёт.
 */
export async function replaceExpiredInvoice(
  orderId: string,
  expiredRef: string,
  patch: AttachInvoicePatch,
): Promise<MarketplaceOrder | null> {
  const client = clientOrThrow();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from('orders')
    .update({
      status: 'pending_payment',
      provider: patch.provider,
      provider_ref: patch.providerRef ?? null,
      provider_invoice_url: patch.providerInvoiceUrl ?? null,
      provider_invoice_expires_at: patch.providerInvoiceExpiresAt ?? null,
      amount_usd: roundMoney(patch.amountUsd),
      promo_code: patch.promoCode ?? null,
      discount_usd: roundMoney(patch.discountUsd ?? 0),
      ...(patch.termDays !== undefined
        ? {
            grant_expires_at:
              patch.termDays === null
                ? null
                : new Date(Date.now() + patch.termDays * 86_400_000).toISOString(),
          }
        : {}),
      updated_at: now,
    })
    .eq('id', orderId)
    .eq('provider_ref', expiredRef)
    .select('*')
    .maybeSingle();

  if (error) mapError(error);
  return data ? orderFromRow(data as OrderRow) : null;
}

/**
 * Захват заказа под выставление счёта.
 *
 * После 105 отдельного lease нет: `provider_ref` уникален, поэтому второй
 * параллельный запрос не создаст второй адрес. Если заказ уже в
 * `pending_payment`, возвращаем его как есть — `pay` переиспользует счёт.
 */
export async function claimInvoiceStart(orderId: string): Promise<MarketplaceOrder | null> {
  const order = await findOrderById(orderId);
  if (!order) return null;
  if (order.status === 'paid' || order.status === 'granted' || order.status === 'fulfilled') {
    return null;
  }
  if (order.status === 'pending_payment') return order;

  return updateMarketplaceOrder(orderId, { status: 'pending_payment' });
}

/** Снять захват, если провайдер не ответил: заказ возвращается в `requested`. */
export async function releaseInvoiceClaim(orderId: string): Promise<void> {
  const client = clientOrThrow();
  await client
    .from('orders')
    .update({ status: 'requested', updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('status', 'pending_payment')
    .is('provider_ref', null)
    .then(() => undefined, () => undefined);
}

/** Снять мёртвый счёт: адрес истёк или сумма больше не соответствует заказу. */
export async function releaseDeadInvoice(
  orderId: string,
  expectedRef: string,
): Promise<void> {
  const client = clientOrThrow();
  await client
    .from('orders')
    .update({
      status: 'requested',
      provider_ref: null,
      provider_invoice_url: null,
      provider_invoice_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId)
    .eq('provider_ref', expectedRef)
    .then(() => undefined, () => undefined);
}
