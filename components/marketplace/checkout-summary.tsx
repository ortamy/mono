'use client';

import { Check } from 'lucide-react';

import type { MarketplaceCopy } from '@/components/marketplace/copy';
import { productLocaleCopy } from '@/components/marketplace/product-card';
import type { CatalogProductDto, CatalogTierDto } from '@/lib/marketplace/api-types';
import {
  formatUsd,
  orderedTiers,
  tierHasPrice,
  tierLimitRows,
} from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';

/**
 * Левая колонка checkout-а: что именно покупает клиент.
 *
 * Цены здесь нет — она в итогах, чтобы на экране не было двух разных чисел.
 * Лимиты печатаются словами из словаря (`limits.*`): `null` — «Безлимит»,
 * `0` — «Не входит», а не «null» и «0».
 */
export interface CheckoutSummaryProps {
  product: CatalogProductDto;
  tier: CatalogTierDto;
  copy: MarketplaceCopy;
  lang: 'ru' | 'en';
  tiers: CatalogTierDto[];
  /** Переключение тарифа доступно только до выставления счёта. */
  tierLocked: boolean;
  onSelectTier: (tier: CatalogTierDto) => void;
}

export function CheckoutSummary({
  product,
  tier,
  copy,
  lang,
  tiers,
  tierLocked,
  onSelectTier,
}: CheckoutSummaryProps) {
  const text = productLocaleCopy(product, lang);
  const rows = tierLimitRows(tier);
  /*
   * Разовый товар (AEO-аудитор) продаётся отчётом, а не подпиской: «Доступ 30
   * дней» рядом с ним — неправда про срок, которого нет.
   */
  const termLabel = product.isOneTime ? copy.detail.oneTime : copy.limits.term(tier.termDays);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.checkout.summaryTitle}</p>
        <h3 className="mt-1 text-h3 text-agentos-ink">{text.name}</h3>
        <p className="mt-2 line-clamp-3 text-small text-agentos-muted">{text.summary}</p>
      </div>

      <div>
        <div
          role="radiogroup"
          aria-label={copy.checkout.summaryTitle}
          className="grid gap-1.5 sm:grid-cols-3"
        >
          {orderedTiers(tiers).map((option) => {
            const active = option.tier === tier.tier;
            return (
              <button
                key={option.tier}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={tierLocked}
                onClick={() => onSelectTier(option)}
                className={cn(
                  'flex flex-col items-start rounded-agentos border px-2.5 py-2 text-left transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                  active
                    ? 'border-agentos-ink bg-agentos-bg'
                    : 'border-agentos-line bg-agentos-card hover:bg-agentos-soft',
                  tierLocked && 'cursor-not-allowed opacity-60',
                )}
              >
                <span className="text-meta font-medium text-agentos-ink">{option.title}</span>
                <span className="mt-0.5 text-meta tabular-nums text-agentos-subtle">
                  {tierHasPrice(option)
                    ? formatUsd(option.priceUsd)
                    : option.tier === 'super-smart'
                      ? copy.limits.priceContactSales
                      : copy.limits.priceOnRequest}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-meta text-agentos-subtle">{termLabel}</p>
      </div>

      <div>
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.checkout.limitsTitle}</p>
        <ul className="mt-2 space-y-1.5">
          {rows.slice(0, 3).map((row) => (
            <li key={row.key} className="text-meta text-agentos-muted">
              {row.key === 'runs'
                ? copy.limits.runs(row.value)
                : row.key === 'safetyRuns'
                  ? copy.limits.safetyRuns(row.value)
                  : row.key === 'pages'
                    ? copy.limits.pages(row.value)
                    : row.key === 'modes'
                      ? copy.limits.modes(row.items ?? [])
                      : copy.limits.artifacts(row.items ?? [])}
            </li>
          ))}
        </ul>
      </div>

      {tier.features.length > 0 ? (
        <div>
          <p className="text-eyebrow uppercase text-agentos-subtle">{copy.checkout.featuresTitle}</p>
          <ul className="mt-2 space-y-1.5">
            {tier.features.slice(0, 3).map((feature) => (
              <li key={feature} className="flex items-start gap-2 text-meta text-agentos-muted">
                <Check
                  size={12}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-agentos-ink"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
