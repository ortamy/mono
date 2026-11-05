import type { MarketplaceTierOffer } from './types';

/**
 * Правило цен Маркетплейса, этап 3.
 *
 * Одна функция на файловый сид и на проверку: миграция 091 делает то же самое
 * в SQL, но код должен уметь собрать тот же каталог без базы. Если правило
 * меняется, меняются оба места и тест `marketplace-pricing` — иначе локальная
 * витрина начнёт врать о ценах прода.
 *
 * Правило:
 *   • Standard — цена остаётся утверждённой;
 *   • Mindful  — Standard × 3.5 (округление до цента);
 *   • Super Smart — 0, то есть Custom / Contact Sales. Ноль не доходит до счёта
 *     (`resolveAgentPaymentSku` отклоняет price <= 0).
 *
 * Кредиты выводятся из Standard-цены той же арифметикой, что миграция 088:
 * `max(3, round(price / 20))`, затем ×4 у Mindful и ×10 у Super Smart. Так файл
 * и база показывают одинаковый остаток, а не «безлимит» из старого сида.
 */

export const MINDFUL_PRICE_MULTIPLIER = 3.5;

/** Конечные лимиты вместо старого `null` («безлимит») у платных уровней. */
export const MINDFUL_RUNS_PER_MONTH = 10;
export const SUPER_SMART_RUNS_PER_MONTH = 30;

export function roundUsd(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

export function mindfulPriceFor(standardUsd: number): number {
  return roundUsd(standardUsd * MINDFUL_PRICE_MULTIPLIER);
}

/** Кредиты Standard-тарифа: та же формула, что в миграции 088. */
export function standardCreditsFor(standardUsd: number): number {
  if (!Number.isFinite(standardUsd) || standardUsd <= 0) return 0;
  return Math.max(3, Math.round(standardUsd / 20));
}

function stage3Limits(
  base: MarketplaceTierOffer,
  tier: 'mindful' | 'super-smart',
  standardCredits: number,
): MarketplaceTierOffer['limits'] {
  return {
    ...base.limits,
    runsPerMonth: tier === 'mindful' ? MINDFUL_RUNS_PER_MONTH : SUPER_SMART_RUNS_PER_MONTH,
    creditsPerMonth:
      tier === 'mindful' ? standardCredits * 4 : standardCredits * 10,
  };
}

/**
 * Применить правило к набору тарифов одного товара.
 *
 * Идемпотентно: повторный вызов на уже преобразованном наборе даёт те же числа.
 */
export function applyStage3Pricing(
  tiers: readonly MarketplaceTierOffer[],
): MarketplaceTierOffer[] {
  const standard = tiers.find((tier) => tier.tier === 'standard');
  const standardPrice = standard?.priceUsd ?? 0;
  const standardCredits = standardCreditsFor(standardPrice);

  return tiers.map((tier) => {
    if (tier.tier === 'standard') return tier;
    if (tier.tier === 'mindful') {
      return {
        ...tier,
        priceUsd: mindfulPriceFor(standardPrice),
        limits: stage3Limits(tier, 'mindful', standardCredits),
      };
    }
    return {
      ...tier,
      priceUsd: 0,
      limits: stage3Limits(tier, 'super-smart', standardCredits),
    };
  });
}
