import { isStubAgent } from '../agents/types';

import { validateBundleItems } from './bundle';
import { getCatalogItemById } from './catalog';
import { MARKETPLACE_TIER_LABEL, type MarketplaceTier } from './types';

/**
 * SKU товара для платёжного контура.
 *
 * `resolvePaymentSku` в lib/payments/sku.ts остаётся синхронным (тарифы/аддон из
 * env/кода). Агент и связка — товары из БД, поэтому их цена и срок резолвятся
 * асинхронно здесь. В токен счёта попадают productId + tier, а не строка
 * `agent:<slug>`: иначе неизвестный SKU превращает валидный платёж в «токен
 * недействителен» и деньги приходят без товара.
 *
 * Связка проходит тот же путь, что агент (`kind: 'agent'` — это форма платёжного
 * конверта, а не тип товара): один счёт, один платёж. Что выдавать — решает
 * `productKind` и `components`, а не SKU-резолвер.
 */

export interface AgentSkuComponent {
  productId: string;
  slug: string;
  tier: MarketplaceTier;
}

export interface AgentResolvedSku {
  kind: 'agent';
  id: 'agent';
  /** Что продаём на самом деле. `kind` выше — конверт платежа. */
  productKind: 'agent' | 'bundle' | 'subscription';
  productId: string;
  productSlug: string;
  tier: MarketplaceTier;
  title: string;
  amount: number;
  currency: 'USD';
  termDays: number | null;
  productStatus: 'draft' | 'live' | 'archived';
  /** Компоненты связки; пусто у одиночного агента. */
  components: readonly AgentSkuComponent[];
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

  /*
   * Заглушка не продаётся ни на витрине, ни по уже выставленному счёту: у роли
   * нет рантайма, поэтому оплата создала бы доступ, который нечем запускать.
   * `allowUnavailable` здесь не помогает — это не «товар снят с продажи», а
   * «товара ещё нет».
   */
  if (isStubAgent(product.slug)) return null;

  const isBundle = product.kind === 'bundle';
  const isSubscription = product.kind === 'subscription';

  /*
   * Товар без runtime-роли продавать нельзя: доступ выдастся, а запускать
   * нечего. Исключения — связка (её проверяет состав) и подписка ОС: у неё
   * тоже нет агента, но продаётся кабинет, а не прогон.
   */
  if (!isBundle && !isSubscription && !product.agentId && !product.agentSlug) return null;

  if (isBundle) {
    const validation = validateBundleItems(product.bundleItems ?? [], {
      allowInactive: options.allowUnavailable === true,
    });
    if (!validation.ok) return null;
  }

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
    productKind: isBundle ? 'bundle' : isSubscription ? 'subscription' : 'agent',
    productId: product.id,
    productSlug: product.slug,
    tier: offer.tier,
    title: `${product.copy.ru.name} · ${MARKETPLACE_TIER_LABEL[offer.tier]}`,
    amount: offer.priceUsd,
    currency: 'USD',
    termDays: offer.termDays,
    productStatus: product.status,
    components: isBundle
      ? (product.bundleItems ?? []).map((item) => ({
          productId: item.productId,
          slug: item.slug,
          tier: offer.tier,
        }))
      : [],
  };
}
