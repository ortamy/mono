import { serviceClient } from '@/lib/store/supabase';

import { creditLimit, currentPeriodDate } from './credits';
import type {
  AccountAccessSnapshot,
  MarketplaceLimits,
  MarketplaceOsState,
  MarketplaceSubscription,
  MarketplaceSubscriptionStatus,
  MarketplaceTierOffer,
} from './types';

/**
 * Периоды Agent OS (`subscriptions`, миграция 106).
 *
 * Один живой период на аккаунт (partial unique in DB). Продление двигает
 * `period_end` от `max(now, period_end)`: повторный вебхук не должен дарить
 * второй месяц. Trial = 7 дней, grace = 3 дня — оба считает Postgres в
 * `account_os_state`, а не TypeScript: UI и сервер обязаны видеть одно и то же.
 *
 * Доступ к кабинету/покупке/запуску решается функцией
 * `account_access_snapshot` (108), а не полями `accounts.plan`.
 */

const LIVE_STATUSES: readonly MarketplaceSubscriptionStatus[] = ['trial', 'active', 'past_due'];

interface SubscriptionRow {
  id: string;
  account_id: string;
  plan_id: string;
  status: string;
  period_start: string;
  period_end: string;
  trial_ends_at: string | null;
  seats: number | null;
  cancel_at_period_end: boolean;
  source_order_id: string | null;
  created_at: string;
  updated_at: string;
}

function clientOrThrow() {
  const client = serviceClient();
  if (!client) throw new Error('Supabase не настроен — подписки доступны только с базой');
  return client;
}

function isSubscriptionStatus(value: unknown): value is MarketplaceSubscriptionStatus {
  return (
    value === 'trial' ||
    value === 'active' ||
    value === 'past_due' ||
    value === 'expired' ||
    value === 'revoked'
  );
}

function subscriptionFromRow(row: SubscriptionRow): MarketplaceSubscription | null {
  if (!isSubscriptionStatus(row.status)) return null;
  return {
    id: row.id,
    accountId: row.account_id,
    planId: row.plan_id,
    status: row.status,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    trialEndsAt: row.trial_ends_at,
    seats: row.seats,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    sourceOrderId: row.source_order_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseSnapshot(value: unknown): AccountAccessSnapshot | null {
  const raw = typeof value === 'string' ? safeJson(value) : value;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;

  const state = record.state;
  if (
    state !== 'trial' &&
    state !== 'active' &&
    state !== 'past_due' &&
    state !== 'expired' &&
    state !== 'revoked' &&
    state !== 'none'
  ) {
    return null;
  }

  return {
    state: state as MarketplaceOsState,
    os: record.os === true,
    canOpenDashboard: record.canOpenDashboard === true,
    canBuyAgents: record.canBuyAgents === true,
    periodEnd: typeof record.periodEnd === 'string' ? record.periodEnd : null,
    graceEndsAt: typeof record.graceEndsAt === 'string' ? record.graceEndsAt : null,
    blocked: record.blocked === true,
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** Последний период подписки. История хранится, но UI показывает последний. */
export async function getSubscription(accountId: string): Promise<MarketplaceSubscription | null> {
  if (!accountId) return null;
  const client = clientOrThrow();
  const { data, error } = await client
    .from('subscriptions')
    .select('*')
    .eq('account_id', accountId)
    .order('period_end', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`subscription read failed: ${error.message}`);
  return data ? subscriptionFromRow(data as SubscriptionRow) : null;
}

/** Живой период: trial/active/past_due. */
export function isSubscriptionLive(
  subscription: Pick<MarketplaceSubscription, 'status'> | null | undefined,
): boolean {
  return Boolean(subscription && LIVE_STATUSES.includes(subscription.status));
}

/**
 * Единственный источник состояния доступа. Считается в Postgres (108), поэтому
 * trial/grace не могут разойтись между API, кабинетом и запуском.
 */
export async function getAccessSnapshot(accountId: string): Promise<AccountAccessSnapshot | null> {
  if (!accountId) return null;
  const client = clientOrThrow();
  const { data, error } = await client.rpc('account_access_snapshot', {
    p_account_id: accountId,
  });
  if (error) {
    console.warn('[marketplace/subscriptions] access snapshot failed:', error.message);
    return null;
  }
  return parseSnapshot(data);
}

/** SKU Agent OS и его тариф: нужен для лимита 1000 кредитов и карточки. */
export async function getOsTier(): Promise<{
  productId: string;
  tier: MarketplaceTierOffer;
} | null> {
  const client = clientOrThrow();
  const { data: product, error: productError } = await client
    .from('marketplace_products')
    .select('id')
    .eq('slug', 'os-base')
    .maybeSingle();
  if (productError) throw new Error(`os-base product read failed: ${productError.message}`);
  if (!product) return null;

  const { data: tier, error: tierError } = await client
    .from('marketplace_tiers')
    .select('*')
    .eq('product_id', product.id)
    .eq('tier', 'standard')
    .eq('is_active', true)
    .maybeSingle();
  if (tierError) throw new Error(`os-base tier read failed: ${tierError.message}`);
  if (!tier) return null;

  return {
    productId: String(product.id),
    tier: {
      id: String(tier.id),
      productId: String(tier.product_id),
      tier: 'standard',
      title: String(tier.title),
      priceUsd: Number(tier.price_usd) || 0,
      currency: 'USD',
      termDays: tier.term_days === null ? null : Number(tier.term_days) || null,
      limits: (tier.limits ?? {}) as MarketplaceLimits,
      features: Array.isArray(tier.features) ? (tier.features as string[]) : [],
      isActive: tier.is_active === true,
      sortOrder: Number(tier.sort_order) || 0,
    },
  };
}

/**
 * Активировать/продлить Agent OS после оплаты заказа.
 *
 * Один живой период: если он есть — двигаем `period_end` от максимума, иначе
 * создаём новый. `os`-entitlement всегда проецирует `period_end`, поэтому гейт
 * видит тот же срок, что и кабинет.
 */
export async function activateSubscription(input: {
  accountId: string;
  orderId: string | null;
  planId?: string;
  days?: number;
  provider?: 'manual' | 'blockbee' | 'stripe';
}): Promise<MarketplaceSubscription> {
  const client = clientOrThrow();
  const planId = input.planId ?? 'os-base';
  const days = input.days && input.days > 0 ? input.days : 30;
  const now = new Date();

  const { data: existingRow, error: existingError } = await client
    .from('subscriptions')
    .select('*')
    .eq('account_id', input.accountId)
    .in('status', [...LIVE_STATUSES])
    .order('period_end', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingError) throw new Error(`subscription read failed: ${existingError.message}`);

  let subId: string;
  let periodEnd: string;

  if (existingRow) {
    const existing = existingRow as SubscriptionRow;
    /*
     * Один заказ = одно продление.
     *
     * Повторный вебхук или ретрай после падения между записью подписки и сменой
     * статуса заказа не должен добавлять второй период: `source_order_id` уже
     * указывает на этот заказ. Пропускаем именно сдвиг срока, но продолжаем
     * ниже — upsert entitlement идемпотентен и до-завершает проекцию доступа.
     */
    if (input.orderId && existing.source_order_id === input.orderId) {
      subId = existing.id;
      periodEnd = existing.period_end;
    } else {
      const base = Math.max(now.getTime(), Date.parse(existing.period_end));
      periodEnd = new Date(base + days * 86_400_000).toISOString();
      const { error } = await client
        .from('subscriptions')
        .update({
          status: 'active',
          plan_id: planId,
          period_end: periodEnd,
          trial_ends_at: null,
          source_order_id: input.orderId,
          provider: input.provider ?? 'manual',
          updated_at: now.toISOString(),
        })
        .eq('id', existing.id);
      if (error) throw new Error(`subscription update failed: ${error.message}`);
      subId = existing.id;
    }
  } else {
    periodEnd = new Date(now.getTime() + days * 86_400_000).toISOString();
    const { data, error } = await client
      .from('subscriptions')
      .insert({
        account_id: input.accountId,
        plan_id: planId,
        status: 'active',
        period_start: now.toISOString(),
        period_end: periodEnd,
        trial_ends_at: null,
        seats: null,
        cancel_at_period_end: false,
        provider: input.provider ?? 'manual',
        source_order_id: input.orderId,
        updated_at: now.toISOString(),
      })
      .select('id')
      .single();
    if (error) throw new Error(`subscription insert failed: ${error.message}`);
    subId = String(data.id);
  }

  const os = await getOsTier();
  if (!os) {
    throw new Error('os-base SKU не найден — примените 107_pricing');
  }

  const { error: entitlementError } = await client
    .from('entitlements')
    .upsert(
      {
        account_id: input.accountId,
        kind: 'os',
        sku_id: 'os-base',
        product_id: os.productId,
        tier: 'standard',
        status: 'active',
        source: 'purchase',
        source_order_id: input.orderId,
        starts_at: now.toISOString(),
        expires_at: periodEnd,
        updated_at: now.toISOString(),
      },
      { onConflict: 'account_id,sku_id' },
    );
  if (entitlementError) throw new Error(`os entitlement upsert failed: ${entitlementError.message}`);

  const subscription = await getSubscription(input.accountId);
  if (!subscription || subscription.id !== subId) {
    throw new Error('subscription written but not readable');
  }
  return subscription;
}

/** Оформить 7-дневный trial. Идемпотентна: живой период не перезапускается. */
export async function grantTrial(accountId: string): Promise<string> {
  if (!accountId) throw new Error('accountId is required');
  const client = clientOrThrow();
  const { data, error } = await client.rpc('grant_os_trial', { p_account_id: accountId });
  if (error) throw new Error(`grant_os_trial failed: ${error.message}`);
  if (typeof data !== 'string' || !data) throw new Error('grant_os_trial returned no id');
  return data;
}

export interface OsCredits {
  /** product_id SKU `os-base`: из него списываются кредиты. */
  productId: string;
  limit: number;
  used: number;
  remaining: number;
  /** `YYYY-MM-DD`, начало месяца UTC. */
  periodDate: string;
}

/**
 * Общий пул кредитов Agent OS: 1000/мес на аккаунт.
 *
 * `used` включает и подтверждённые, и зарезервированные кредиты: остаток в
 * кабинете должен уменьшаться сразу после запуска, не дожидаясь settle.
 * `null` — база/счётчик недоступны (fail closed для гейта, «нет данных» для UI).
 */
export async function getOsCredits(accountId: string): Promise<OsCredits | null> {
  if (!accountId) return null;

  const os = await getOsTier();
  if (!os) return null;

  const limit = creditLimit(os.tier.limits);
  const periodDate = currentPeriodDate();
  const client = serviceClient();
  if (!client) return null;

  const { data, error } = await client
    .from('usage_counters')
    .select('used_credits, reserved_credits')
    .eq('account_id', accountId)
    .eq('product_id', os.productId)
    .eq('period_start', periodDate)
    .maybeSingle();

  if (error) {
    console.warn('[marketplace/subscriptions] credits read failed:', error.message);
    return null;
  }

  const usedRaw = data ? Number(data.used_credits) : 0;
  const reservedRaw = data ? Number(data.reserved_credits) : 0;
  if (!Number.isFinite(usedRaw) || usedRaw < 0) return null;

  const used = usedRaw + (Number.isFinite(reservedRaw) && reservedRaw > 0 ? reservedRaw : 0);

  return {
    productId: os.productId,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    periodDate,
  };
}
