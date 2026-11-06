import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import { getCatalogItemById, getCatalogItemBySlug } from './catalog';
import { normalizeLimits } from './capabilities';
import {
  installIsUsable,
  type AccountInstalledAgent,
  type MarketplaceEntitlement,
  type MarketplaceInstallSource,
  type MarketplaceInstallStatus,
  type MarketplaceTier,
} from './types';

/**
 * Установленные агенты (доступ тенанта).
 *
 * Одна строка на (account_id, product_id): апгрейд меняет tier, история покупок
 * остаётся в marketplace_orders. Чтение идёт только по account_id из сессии.
 *
 * Если Supabase настроен, а таблицы 080 нет — fail closed. Файловый fallback
 * допустим только когда базы нет вообще (локальная разработка/тесты): иначе
 * прод молча жил бы на JSON, а оплата «терялась» при рестарте.
 */

const FILE_PATH =
  process.env.MONO_MARKETPLACE_INSTALLS_STORE ||
  join(process.cwd(), 'data', 'marketplace-installs.json');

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
  product_id: string;
  tier: string;
  status: string;
  source: string;
  order_id: string | null;
  payment_id: string | null;
  /** Колонка миграции 103; до неё в строке её просто нет. */
  bundle_product_id?: string | null;
  started_at: string;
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
  return value === 'purchase' || value === 'manual_grant' || value === 'trial' || value === 'admin';
}

function installFromRow(row: InstallRow): AccountInstalledAgent | null {
  if (!isTier(row.tier) || !isStatus(row.status) || !isSource(row.source)) return null;
  return {
    id: row.id,
    accountId: row.account_id,
    productId: row.product_id,
    tier: row.tier,
    status: row.status,
    source: row.source,
    orderId: row.order_id ?? null,
    paymentId: row.payment_id ?? null,
    bundleProductId: row.bundle_product_id ?? null,
    startedAt: row.started_at,
    expiresAt: row.expires_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function installToRow(install: AccountInstalledAgent) {
  const row: Record<string, unknown> = {
    id: install.id,
    account_id: install.accountId,
    product_id: install.productId,
    tier: install.tier,
    status: install.status,
    source: install.source,
    order_id: install.orderId,
    payment_id: install.paymentId,
    started_at: install.startedAt,
    expires_at: install.expiresAt,
    created_at: install.createdAt,
    updated_at: install.updatedAt,
  };

  // Как и поля промокода в заказах: пишем только когда значение есть, иначе
  // установка агента падала бы на базе, где 103 ещё не применена.
  if (install.bundleProductId) row.bundle_product_id = install.bundleProductId;

  return row;
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFileInstalls(): AccountInstalledAgent[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as AccountInstalledAgent[]) : [];
  } catch (error) {
    console.warn(
      '[marketplace/entitlements] store is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

function writeFileInstalls(installs: AccountInstalledAgent[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const temp = `${FILE_PATH}.tmp`;
  writeFileSync(temp, `${JSON.stringify(installs, null, 2)}\n`, 'utf8');
  renameSync(temp, FILE_PATH);
}

function mutateFile<T>(fn: (installs: AccountInstalledAgent[]) => T): Promise<T> {
  const next = writeQueue.then(() => {
    const installs = readFileInstalls();
    const result = fn(installs);
    writeFileInstalls(installs.slice(-2000));
    return result;
  });
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function getInstall(
  accountId: string,
  productId: string,
): Promise<AccountInstalledAgent | null> {
  if (!accountId || !productId) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('account_installed_agents')
      .select('*')
      .eq('account_id', accountId)
      .eq('product_id', productId)
      .maybeSingle();
    if (error) {
      if (MISSING_TABLE.test(error.message)) {
        throw new MarketplaceInstallStoreError(
          'Таблица account_installed_agents не создана — примените миграцию 080',
          'MISSING_TABLE',
        );
      }
      throw new Error(`install read failed: ${error.message}`);
    }
    return data ? installFromRow(data as InstallRow) : null;
  }

  return (
    readFileInstalls().find(
      (install) => install.accountId === accountId && install.productId === productId,
    ) ?? null
  );
}

export async function listInstalls(accountId: string): Promise<AccountInstalledAgent[]> {
  if (!accountId) return [];

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('account_installed_agents')
      .select('*')
      .eq('account_id', accountId)
      .order('updated_at', { ascending: false });
    if (error) {
      if (MISSING_TABLE.test(error.message)) {
        throw new MarketplaceInstallStoreError(
          'Таблица account_installed_agents не создана — примените миграцию 080',
          'MISSING_TABLE',
        );
      }
      throw new Error(`install list failed: ${error.message}`);
    }
    return ((data || []) as InstallRow[])
      .map(installFromRow)
      .filter((install): install is AccountInstalledAgent => install !== null);
  }

  return readFileInstalls()
    .filter((install) => install.accountId === accountId)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export interface UpsertInstallInput {
  accountId: string;
  productId: string;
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
 * Создать/обновить установку.
 *
 * `started_at` существующей строки не перезаписывается: дата «когда впервые
 * получил доступ» важнее даты апгрейда, а срок живёт в expires_at.
 */
export async function upsertInstall(input: UpsertInstallInput): Promise<AccountInstalledAgent> {
  const now = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new MarketplaceInstallStoreError('Supabase не настроен', 'MISSING_TABLE');

    const existing = await getInstall(input.accountId, input.productId);
    const install: AccountInstalledAgent = {
      id: existing?.id ?? randomUUID(),
      accountId: input.accountId,
      productId: input.productId,
      tier: input.tier,
      status: input.status ?? 'active',
      source: input.source,
      orderId: input.orderId ?? existing?.orderId ?? null,
      paymentId: input.paymentId ?? existing?.paymentId ?? null,
      bundleProductId: input.bundleProductId ?? existing?.bundleProductId ?? null,
      startedAt: existing?.startedAt ?? input.startedAt ?? now,
      expiresAt: input.expiresAt ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const { data, error } = await client
      .from('account_installed_agents')
      .upsert(installToRow(install), { onConflict: 'account_id,product_id' })
      .select('*')
      .single();

    if (error) {
      if (MISSING_TABLE.test(error.message)) {
        throw new MarketplaceInstallStoreError(
          'Таблица account_installed_agents не создана — примените миграцию 080',
          'MISSING_TABLE',
        );
      }
      throw new Error(`install write failed: ${error.message}`);
    }
    const mapped = installFromRow(data as InstallRow);
    if (!mapped) throw new MarketplaceInstallStoreError('install write returned an invalid row');
    return mapped;
  }

  return mutateFile((installs) => {
    const existing = installs.find(
      (install) => install.accountId === input.accountId && install.productId === input.productId,
    );
    if (existing) {
      existing.tier = input.tier;
      existing.status = input.status ?? 'active';
      existing.source = input.source;
      existing.orderId = input.orderId ?? existing.orderId;
      existing.paymentId = input.paymentId ?? existing.paymentId;
      // Происхождение не затираем пустым значением: компонент, купленный
      // отдельно, не должен «стать» частью связки задним числом.
      if (input.bundleProductId) existing.bundleProductId = input.bundleProductId;
      existing.expiresAt = input.expiresAt ?? null;
      existing.updatedAt = now;
      return existing;
    }

    const install: AccountInstalledAgent = {
      id: randomUUID(),
      accountId: input.accountId,
      productId: input.productId,
      tier: input.tier,
      status: input.status ?? 'active',
      source: input.source,
      orderId: input.orderId ?? null,
      paymentId: input.paymentId ?? null,
      bundleProductId: input.bundleProductId ?? null,
      startedAt: input.startedAt ?? now,
      expiresAt: input.expiresAt ?? null,
      createdAt: now,
      updatedAt: now,
    };
    installs.push(install);
    return install;
  });
}

export async function revokeInstall(
  accountId: string,
  productId: string,
): Promise<AccountInstalledAgent | null> {
  const existing = await getInstall(accountId, productId);
  if (!existing) return null;

  const now = new Date().toISOString();
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');
    const { data, error } = await client
      .from('account_installed_agents')
      .update({ status: 'revoked', updated_at: now })
      .eq('account_id', accountId)
      .eq('product_id', productId)
      .select('*')
      .single();
    if (error) throw new Error(`install revoke failed: ${error.message}`);
    return installFromRow(data as InstallRow);
  }

  return mutateFile((installs) => {
    const found = installs.find(
      (install) => install.accountId === accountId && install.productId === productId,
    );
    if (!found) return null;
    found.status = 'revoked';
    found.updatedAt = now;
    return found;
  });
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
