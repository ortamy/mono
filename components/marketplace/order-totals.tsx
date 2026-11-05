'use client';

import type { MarketplaceCheckoutCopy } from '@/components/marketplace/copy';
import { formatUsdCents } from '@/lib/marketplace/catalog-ui';

/**
 * Итоги заказа: подытог, скидка, к оплате.
 *
 * Строка скидки появляется только когда скидка есть — пустая строка «Скидка $0»
 * читается как ошибка. Все суммы приходят с сервера; компонент не считает.
 */
export interface OrderTotalsProps {
  priceUsd: number;
  discountUsd: number;
  amountUsd: number;
  discountPercent: number;
  copy: MarketplaceCheckoutCopy;
}

export function OrderTotals({
  priceUsd,
  discountUsd,
  amountUsd,
  discountPercent,
  copy,
}: OrderTotalsProps) {
  return (
    <dl className="space-y-1.5 text-small">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-agentos-muted">{copy.subtotal}</dt>
        <dd className="tabular-nums text-agentos-ink">{formatUsdCents(priceUsd)}</dd>
      </div>

      {discountUsd > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <dt className="text-agentos-muted">{copy.discount(discountPercent)}</dt>
          <dd className="tabular-nums text-agentos-ink">−{formatUsdCents(discountUsd)}</dd>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-agentos-line pt-2">
        <dt className="text-ui font-medium text-agentos-ink">{copy.total}</dt>
        <dd className="text-h3 tabular-nums text-agentos-ink">{formatUsdCents(amountUsd)}</dd>
      </div>
    </dl>
  );
}
