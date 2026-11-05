import { getCatalogItemById } from './catalog';
import { MARKETPLACE_TIER_LABEL, type MarketplaceTier } from './types';

/**
 * SKU агента для платёжного контура.
 *
 * `resolvePaymentSku` в lib/payments/sku.ts остаётся синхронным (тарифы/аддон из
 * env/кода). Агент — товар из БД, поэтому его цена и срок резолвятся асинхронно
 * здесь. В токен счёта попадают productId + tier, а не строка `agent:<slug>`:
 * иначе неизвестный SKU превращает валидный платёж в «токен недействителен» и
 * деньги приходят без товара.
 */

export interface AgentResolvedSku {
  kind: 'agent';
  id: 'agent';
  productId: string;
  productSlug: string;
  tier: MarketplaceTier;
  title: string;
  amount: number;
  currency: 'USD';
  termDays: number | null;
  productStatus: 'draft' | 'live' | 'archived';
}

export interface ResolveAgentSkuOptions {
  /**
   * Для вебхука/сверки: счёт уже выставлен, деньги могут прийти даже если товар
   * успели снять с продажи. Доступ обязан быть выдан. Для checkout — false.
   */
  allowUnavailable?: boolean;
}

export async function resolveAgentPaymentSku(
  productId: string,
  tier: string,
  options: ResolveAgentSkuOptions = {},
): Promise<AgentResolvedSku | null> {
  if (!productId) return null;
  if (tier !== 'standard' && tier !== 'mindful' && tier !== 'super-smart') return null;

  const product = await getCatalogItemById(productId, {
    includeDraft: true,
    includeInactive: true,
  });
  if (!product) return null;

  // Товар без runtime-роли продавать нельзя: доступ выдастся, а запускать
  // нечего. Это ловит состояние «083 применён раньше 078» (agent_id = NULL).
  if (!product.agentId && !product.agentSlug) return null;

  const offer = product.tiers.find((item) => item.tier === tier);
  if (!offer) return null;

  if (!options.allowUnavailable) {
    if (product.status !== 'live') return null;
    if (!offer.isActive) return null;
    if (offer.priceUsd <= 0) return null;
    if (offer.termDays === null || offer.termDays < 1) return null;
  }

  return {
    kind: 'agent',
    id: 'agent',
    productId: product.id,
    productSlug: product.slug,
    tier: offer.tier,
    title: `${product.copy.ru.name} · ${MARKETPLACE_TIER_LABEL[offer.tier]}`,
    amount: offer.priceUsd,
    currency: 'USD',
    termDays: offer.termDays,
    productStatus: product.status,
  };
}
