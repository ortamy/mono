'use client';

import { useState } from 'react';

import AuditWidget from '@/components/lead-gen/audit-widget';
import { MarketplaceCheckoutModal } from '@/components/marketplace/checkout-modal';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import { AUDIT_CARD_UI } from '@/data/ai-audit';
import type { AuditOffer } from '@/components/lead-gen/audit-result-modal';
import type { CatalogProductDto, CheckoutMethodsDto } from '@/lib/marketplace/api-types';
import { formatUsd, orderedTiers, tierHasPrice } from '@/lib/marketplace/catalog-ui';

/**
 * Сканер в hero карточки товара.
 *
 * Зачем: карточка продаёт разовую работу за $49, а скан показывает, за что
 * платят — оценку 0–100, три боли и технический чек-лист. Это демо самого
 * продукта, а не второй маркетинговый блок.
 *
 * Почему один остров, а не два независимых: чек и checkout должны знать друг о
 * друге. Оффер в подвале модалки закрывает отчёт и открывает checkout этого
 * SKU (две Radix-модалки одновременно ломают фокус-трап), а закрытый отчёт
 * оставляет на карточке «чек» — контекст не теряется.
 *
 * Модалка результата живёт внутри `AuditWidget` и грузится отдельным чанком
 * (`ssr: false`), поэтому первый экран карточки не тянет 900-пиксельный отчёт.
 */
export function CardScan({
  product,
  lang,
  methods,
}: {
  product: CatalogProductDto;
  lang: MarketplaceLang;
  /** Доступность методов оплаты с сервера: в клиенте env не читаем. */
  methods?: CheckoutMethodsDto;
}) {
  const copy = marketplaceCopy(lang);
  const card = AUDIT_CARD_UI[lang];
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  /*
   * Цена и срок — из тарифа, а не из строки. На карточке и в модалке должна
   * быть одна пара «$49 / 30 дней»; первый тариф с ценой — тот же, что панель
   * покупки открывает по умолчанию (`defaultTier` в checkout-modal).
   */
  const priced = orderedTiers(product.tiers).find((tier) => tierHasPrice(tier)) ?? null;
  const priceLabel = priced ? formatUsd(priced.priceUsd) : '';
  const termDays = priced?.termDays ?? 30;

  const offer: AuditOffer = {
    kind: 'action',
    label: card.offerCta,
    headline: card.offerHeadline,
    note: card.offerNote(priceLabel, termDays),
    onClick: () => setCheckoutOpen(true),
  };

  return (
    <>
      <AuditWidget
        lang={lang}
        variant="embedded"
        persistOnClose
        inputId={`card-scan-${product.slug}`}
        offer={offer}
      />

      <MarketplaceCheckoutModal
        product={checkoutOpen ? product : null}
        copy={copy}
        lang={lang}
        methods={methods}
        onClose={() => setCheckoutOpen(false)}
      />
    </>
  );
}
