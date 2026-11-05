import type { IntelligenceLevel } from '@/lib/accounts/types';

/**
 * Изоморфные типы Agent Marketplace.
 *
 * Здесь нет `node:fs`, Supabase и React: типы читают и серверные роуты, и
 * клиентский кабинет. Хранилища — в `catalog.ts` / `orders.ts` / `entitlements.ts`.
 *
 * `MarketplaceTier` — это тот же канон, что `IntelligenceLevel` (069):
 * `standard | mindful | super-smart`, через дефис. Второе написание
 * (`super_smart`) создало бы два несовместимых enum в БД, API и ключах фич.
 */

export type MarketplaceTier = IntelligenceLevel;

export const MARKETPLACE_TIERS = ['standard', 'mindful', 'super-smart'] as const;

export function isMarketplaceTier(value: unknown): value is MarketplaceTier {
  return value === 'standard' || value === 'mindful' || value === 'super-smart';
}

/** Человекочитаемая подпись тарифа для админки и писем. */
export const MARKETPLACE_TIER_LABEL: Record<MarketplaceTier, string> = {
  standard: 'Standard',
  mindful: 'Mindful',
  'super-smart': 'Super Smart',
};

export type MarketplaceProductStatus = 'draft' | 'live' | 'archived';
export type MarketplaceProductKind = 'agent' | 'bundle' | 'service';
export type MarketplaceInstallStatus = 'active' | 'suspended' | 'expired' | 'revoked';
export type MarketplaceInstallSource = 'purchase' | 'manual_grant' | 'trial' | 'admin';
export type MarketplaceOrderStatus =
  | 'requested'
  | 'pending_payment'
  | 'paid'
  | 'granted'
  | 'cancelled'
  | 'expired'
  | 'refunded';
export type MarketplaceOrderProvider = 'manual' | 'blockbee' | 'stripe';

export interface MarketplaceCopyBlock {
  name: string;
  summary: string;
  description: string;
  features: string[];
}

export type MarketplaceCopy = Record<'ru' | 'en', MarketplaceCopyBlock>;

/**
 * Лимиты тарифа.
 *
 * `null` — явный безлимит; `0` — «нельзя». Отсутствие поля — ошибка
 * конфигурации: `normalizeLimits` подставляет безопасный ноль/пустой список,
 * а не открывает безлимит.
 */
export interface MarketplaceLimits {
  runsPerMonth: number | null;
  /**
   * Кредиты периода (миграция 088). Один кредит — вес прогона, а не вызов
   * инструмента: 1 + (страницы−1) + артефакты + 2 за acceptance.
   *
   * `null`/`undefined` — «не настроено»: лимит выводится из `runsPerMonth`.
   * Если и там `null` (старый «безлимит»), кредитный лимит равен 0 — запуск
   * закрыт. Явный безлимит кредитов не поддерживается: это деньги.
   */
  creditsPerMonth?: number | null;
  /** Потолок кредитов на один прогон. `undefined` — безопасный дефолт из кода. */
  maxCreditsPerRun?: number | null;
  /** Бюджет вызовов инструментов на прогон: cost guard, а не биллинг. */
  maxToolCallsPerRun?: number | null;
  safetyRunsPerDay: number | null;
  maxPagesPerRun: number | null;
  artifacts: string[];
  modes: string[];
  maxOutputTokens: number | null;
}

export interface MarketplaceProduct {
  id: string;
  slug: string;
  /** Runtime-роль, которая исполняет товар. NULL — «скоро» или сервис. */
  agentId: string | null;
  /** Денормализованный slug для UI/запуска; в БД берётся join-ом. */
  agentSlug: string | null;
  kind: MarketplaceProductKind;
  category: string;
  status: MarketplaceProductStatus;
  featured: boolean;
  sortOrder: number;
  icon: string | null;
  coverUrl: string | null;
  copy: MarketplaceCopy;
  version: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceTierOffer {
  id: string;
  productId: string;
  tier: MarketplaceTier;
  title: string;
  priceUsd: number;
  currency: 'USD';
  /** NULL — бессрочно. */
  termDays: number | null;
  limits: MarketplaceLimits;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

export interface MarketplaceCatalogItem extends MarketplaceProduct {
  tiers: MarketplaceTierOffer[];
}

export interface AccountInstalledAgent {
  id: string;
  accountId: string;
  productId: string;
  tier: MarketplaceTier;
  status: MarketplaceInstallStatus;
  source: MarketplaceInstallSource;
  orderId: string | null;
  paymentId: string | null;
  startedAt: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceOrder {
  id: string;
  accountId: string;
  productId: string;
  tier: MarketplaceTier;
  status: MarketplaceOrderStatus;
  provider: MarketplaceOrderProvider;
  amountUsd: number;
  termDays: number | null;
  currency: 'USD';
  note: string;
  /** Применённый промокод; null — покупка без скидки. */
  promoCode: string | null;
  /** Размер скидки в USD на момент заказа. */
  discountUsd: number;
  paymentIntentId: string | null;
  paymentId: string | null;
  providerPaymentId: string | null;
  grantExpiresAt: string | null;
  requestedAt: string;
  paidAt: string | null;
  grantedAt: string | null;
  closedAt: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Разрешённый доступ: продукт + тариф + установка + действующие лимиты. */
export interface MarketplaceEntitlement {
  product: MarketplaceCatalogItem;
  tier: MarketplaceTierOffer;
  install: AccountInstalledAgent;
  limits: MarketplaceLimits;
}

/** true — установка действует сейчас (active и срок не истёк). */
export function installIsUsable(
  install: Pick<AccountInstalledAgent, 'status' | 'expiresAt'>,
  now: number = Date.now(),
): boolean {
  if (install.status !== 'active') return false;
  if (!install.expiresAt) return true;
  const parsed = Date.parse(install.expiresAt);
  return Number.isFinite(parsed) ? parsed > now : false;
}
