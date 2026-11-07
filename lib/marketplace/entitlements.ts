import { randomUUID } from 'node:crypto';

import { serviceClient } from '@/lib/store/supabase';

import { getCatalogItemById, getCatalogItemBySlug } from './catalog';
import { normalizeLimits } from './capabilities';
import {
  installIsUsable,
  type AccountInstalledAgent,
  type MarketplaceCatalogItem,
  type MarketplaceEntitlement,
  type MarketplaceInstallSource,
  type MarketplaceInstallStatus,
  type MarketplaceTier,
} from './types';

/**
 * Доступы аккаунта (`entitlements`, миграция 106).
 *
 * Одна строка на `(account_id, sku_id)`:
 *   • `kind='os'` — подписка Agent OS (`sku_id='os-base'`);
 *   • `kind='product'` — агент каталога;
 *   • `kind='bundle'` — связка (витрина; runtime дают product-доступы).
 *
 * Это единственный источник ответа «что клиент видит и может запускать».
 * `accounts.plan`, `dashboard_tier` и `intelligence_level` после 105 удалены —
 * UI не должен читать тариф из аккаунта.
 *
 * Файлового fallback нет: доступ — это деньги, и JSON на диске не переживёт
 * рестарт. Нет базы — нет доступа (fail closed).
 */

const MISSING_TABLE = /does not exist|schema cache|Could not find the table/i;

export class MarketplaceInstallStoreError extends Error {
  readonly code: 'MISSING_TABLE' | 'INVALID';
  constructor(message: string, code: 'MISSING_TABLE' | 'INVALID' = 'INVALID') {
    super(message);
    this.name = 'MarketplaceInstallStoreError';
    this.code = code;
  }
}

interface InstallRow {
  id: string;
  account_id: string;
  kind: string;
  sku_id: string;
  product_id: string;
  tier: string | null;
  status: string;
  source: string;
  source_order_id: string | null;
  bundle_product_id: string | null;
  starts_at: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

function isTier(value: unknown): value is MarketplaceTier {
  return value === 'standard' || value === 'mindful' || value === 'super-smart';
}

function isStatus(value: unknown): value is MarketplaceInstallStatus {
  return value === 'active' || value === 'suspended' || value === 'expired' || value === 'revoked';
}

function isSource(value: unknown): value is MarketplaceInstallSource {
  return (
    value === 'purchase' ||
    value === 'manual_grant' ||
    value === 'trial' ||
    value === 'admin' ||
    value === 'bundle'
  );
}

function isKind(value: unknown): value is 'os' | 'product' | 'bundle' {
  return value === 'os' || value === 'product' || value === 'bundle';
}

function installFromRow(row: InstallRow): AccountInstalledAgent | null {
  if (!isTier(row.tier) || !isStatus(row.status) || !isSource(row.source)) return null;
  return {
    id: row.id,
    accountId: row.account_id,
    productId: row.product_id,
    skuId: row.sku_id,
    kind: isKind(row.kind) ? row.kind : undefined,
    tier: row.tier,
    status: row.status,
    source: row.source,
    orderId: row.source_order_id ?? null,
    // Легаси-поле DTO: отдельной книги payments больше нет.
    paymentId: null,
    bundleProductId: row.bundle_product_id ?? null,
    startedAt: row.starts_at,
    expiresAt: row.expires_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function clientOrThrow() {
  const client = serviceClient();
  if (!client) {
    throw new MarketplaceInstallStoreError(
      'Supabase не настроен — доступы доступны только с базой',
      'MISSING_TABLE',
    );
  }
  return client;
}

function mapError(error: { message: string }): never {
  if (MISSING_TABLE.test(error.message)) {
    throw new MarketplaceInstallStoreError(
      'Таблица entitlements не создана — примените миграцию 106',
      'MISSING_TABLE',
    );
  }
  throw new Error(`marketplace entitlements: ${error.message}`);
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

function entitlementKindForProduct(kind: string): 'os' | 'product' | 'bundle' {
  if (kind === 'subscription') return 'os';
  if (kind === 'bundle') return 'bundle';
  return 'product';
}

export async function getInstall(
  accountId: string,
  productId: string,
): Promise<AccountInstalledAgent | null> {
  if (!accountId || !productId) return null;
  const client = clientOrThrow();
  const { data, error } = await client
    .from('entitlements')
    .select('*')
    .eq('account_id', accountId)
    .eq('product_id', productId)
    .maybeSingle();
  if (error) mapError(error);
  return data ? installFromRow(data as InstallRow) : null;
}

export async function getInstallBySku(
  accountId: string,
  skuId: string,
): Promise<AccountInstalledAgent | null> {
  if (!accountId || !skuId) return null;
  const client = clientOrThrow();
  const { data, error } = await client
    .from('entitlements')
    .select('*')
    .eq('account_id', accountId)
    .eq('sku_id', skuId)
    .maybeSingle();
  if (error) mapError(error);
  return data ? installFromRow(data as InstallRow) : null;
}

export async function listInstalls(accountId: string): Promise<AccountInstalledAgent[]> {
  if (!accountId) return [];
  const client = clientOrThrow();
  const { data, error } = await client
    .from('entitlements')
    .select('*')
    .eq('account_id', accountId)
    .order('updated_at', { ascending: false });
  if (error) mapError(error);
  return ((data || []) as InstallRow[])
    .map(installFromRow)
    .filter((install): install is AccountInstalledAgent => install !== null);
}

export interface UpsertInstallInput {
  accountId: string;
  productId: string;
  /** Канонический SKU; без него берётся slug товара. */
  skuId?: string;
  kind?: 'os' | 'product' | 'bundle';
  tier: MarketplaceTier;
  status?: MarketplaceInstallStatus;
  source: MarketplaceInstallSource;
  orderId?: string | null;
  paymentId?: string | null;
  /** Из какой связки пришёл компонент; NULL/undefined — куплен отдельно. */
  bundleProductId?: string | null;
  startedAt?: string;
  expiresAt?: string | null;
}

/**
 * Создать/обновить доступ.
 *
 * `starts_at` существующей строки не перезаписывается: дата «когда впервые
 * получил доступ» важнее даты апгрейда, а срок живёт в `expires_at`.
 */
export async function upsertInstall(input: UpsertInstallInput): Promise<AccountInstalledAgent> {
  const client = clientOrThrow();
  const now = new Date().toISOString();
  const meta = await productMeta(input.productId);
  const skuId = input.skuId ?? meta?.slug ?? input.productId;
  const kind = input.kind ?? (meta ? entitlementKindForProduct(meta.kind) : 'product');

  const existing = await getInstallBySku(input.accountId, skuId);

  const row: Record<string, unknown> = {
    id: existing?.id ?? randomUUID(),
    account_id: input.accountId,
    kind,
    sku_id: skuId,
    product_id: input.productId,
    tier: input.tier,
    status: input.status ?? 'active',
    source: input.source,
    source_order_id: input.orderId ?? existing?.orderId ?? null,
    bundle_product_id: input.bundleProductId ?? existing?.bundleProductId ?? null,
    starts_at: existing?.startedAt ?? input.startedAt ?? now,
    expires_at: input.expiresAt ?? null,
    created_at: existing?.createdAt ?? now,
    updated_at: now,
  };

  const { data, error } = await client
    .from('entitlements')
    .upsert(row, { onConflict: 'account_id,sku_id' })
    .select('*')
    .single();

  if (error) mapError(error);

  const mapped = installFromRow(data as InstallRow);
  if (!mapped) throw new MarketplaceInstallStoreError('entitlement write returned an invalid row');
  return mapped;
}

export async function revokeInstall(
  accountId: string,
  productId: string,
): Promise<AccountInstalledAgent | null> {
  const existing = await getInstall(accountId, productId);
  if (!existing) return null;

  const client = clientOrThrow();
  const { data, error } = await client
    .from('entitlements')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('account_id', accountId)
    .eq('product_id', productId)
    .select('*')
    .maybeSingle();
  if (error) mapError(error);
  return data ? installFromRow(data as InstallRow) : null;
}

/** Действующий доступ: установка + продукт + тариф + нормализованные лимиты. */
export async function resolveEntitlement(
  accountId: string,
  productId: string,
  now: number = Date.now(),
): Promise<MarketplaceEntitlement | null> {
  const install = await getInstall(accountId, productId);
  if (!install || !installIsUsable(install, now)) return null;

  const product = await getCatalogItemById(productId, { includeDraft: true, includeInactive: true });
  if (!product) return null;

  const tier = product.tiers.find((item) => item.tier === install.tier);
  if (!tier) return null;

  return {
    product,
    tier,
    install,
    limits: normalizeLimits(tier.limits),
  };
}

export async function resolveEntitlementBySlug(
  accountId: string,
  productSlug: string,
  now: number = Date.now(),
): Promise<MarketplaceEntitlement | null> {
  const product = await getCatalogItemBySlug(productSlug, {
    includeDraft: true,
    includeInactive: true,
  });
  if (!product) return null;
  return resolveEntitlement(accountId, product.id, now);
}

/** Каталог-товар для страницы/кабинета: draft тоже читается (для владельца). */
export async function resolveCatalogProduct(productId: string): Promise<MarketplaceCatalogItem | null> {
  return getCatalogItemById(productId, { includeDraft: true, includeInactive: true });
}
