'use client';

import { useState } from 'react';

import AuditWidget from '@/components/lead-gen/audit-widget';
import { MarketplaceCheckoutModal } from '@/components/marketplace/checkout-modal';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { AuditBuy } from '@/components/lead-gen/audit-result-modal';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import type { CatalogProductDto, CheckoutMethodsDto } from '@/lib/marketplace/api-types';

/**
 * Сканер в hero карточки товара.
 *
 * Зачем: карточка продаёт разовую работу за $49, а скан показывает, за что
 * платят — оценку 0–100, три боли и технический чек-лист. Это демо самого
 * продукта, а не второй маркетинговый блок.
 *
 * Почему один остров, а не два независимых: чек и checkout должны знать друг о
 * друге. «Купить» в пейволле модалки закрывает отчёт и открывает checkout этого
 * SKU (две Radix-модалки одновременно ломают фокус-трап), а закрытый отчёт
 * оставляет на карточке «чек» — контекст не теряется. Цена в пейволле — общая
 * константа `AEO_ONE_TIME_PRICE_LABEL`: $49 у товара один, и второй источник
 * суммы разъехался бы с оффером лендинга.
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
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  /**
   * Сайт успешного скана. Держим здесь, а не в модалке результата: после
   * закрытия отчёта оффер «Купить» должен открыть checkout уже с этим URL.
   */
  const [siteUrl, setSiteUrl] = useState('');

  /**
   * Запомнить сайт и продублировать его в `?site=`: sticky-панель покупки
   * читает query в момент оплаты и не теряет контекст, даже если скан был
   * раньше, чем клик по «Купить».
   */
  function handleResult(result: AuditResponse) {
    const next = (result.url.final || result.url.requested || '').trim();
    if (!next) return;

    setSiteUrl(next);

    try {
      const params = new URLSearchParams(window.location.search);
      params.set('site', next);
      const search = params.toString();
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`,
      );
    } catch {
      // History API может быть недоступен в песочнице — сайт всё равно уйдёт
      // в checkout пропом, query лишь страховка для sticky-панели.
    }
  }

  return (
    <>
      {/* Единственное действие покупки — «Купить» в пейволле: ссылка вела бы
          сама на себя, поэтому кнопка открывает checkout этого SKU. */}
      <AuditWidget
        lang={lang}
        variant="embedded"
        persistOnClose
        inputId={`card-scan-${product.slug}`}
        buy={{ kind: 'action', onClick: () => setCheckoutOpen(true) }}
        onResult={handleResult}
      />

      <MarketplaceCheckoutModal
        product={checkoutOpen ? product : null}
        copy={copy}
        lang={lang}
        methods={methods}
        siteUrl={siteUrl}
        onClose={() => setCheckoutOpen(false)}
      />
    </>
  );
}
