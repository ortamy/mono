import type { Metadata } from 'next';
import { Suspense } from 'react';

import CatalogBrowser from '@/components/marketplace/catalog-browser';
import CatalogFallback from '@/components/marketplace/catalog-fallback';
import { MarketplaceHero } from '@/components/marketplace/marketplace-hero';
import { MarketplaceSteps } from '@/components/marketplace/marketplace-sections';
import { marketplaceCopy } from '@/components/marketplace/copy';
import { MarketplaceJsonLd } from '@/components/seo/marketplace-json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { MARKETPLACE_SEED } from '@/data/marketplace';
import { listCatalog } from '@/lib/marketplace/catalog';
import { lowestCatalogPrice } from '@/lib/marketplace/catalog-ui';
import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия витрины Agent Marketplace.
 *
 * Страница — каталог, а не лендинг листа ожидания: hero с большим поиском и
 * одна сетка карточек на весь каталог. «Рекомендуемые» не выносятся отдельной
 * полкой: в сортировке «Популярные» featured-товары идут первыми, а бейдж «ХИТ»
 * на карточке объясняет их место. Видимый каталог тянет клиентский
 * `CatalogBrowser` из `GET /api/marketplace/catalog` (единственный источник —
 * API, не seed). Сервер читает тот же каталог только для JSON-LD.
 *
 * Секции «Ранний доступ» больше нет: магазин продаёт. Заявка живёт там, где у
 * товара нет цены, — в карточке и в модалке («Оставить заявку»), а не отдельным
 * блоком в конце страницы.
 *
 * `robots: noindex` снят: витрина открыта для индексации и входит в sitemap
 * парой `/marketplace` ↔ `/en/marketplace`. JSON-LD ItemList/Product строится
 * на сервере из того же каталога (`listCatalog`), чтобы названия и цены были
 * в сыром HTML, а не только в клиентском `CatalogBrowser`.
 *
 * Hero (2026-11): по центру, как на `/ai-search`, с большим полем поиска. Числа
 * для бейджей («10+ агентов», «от $49») считаются из того же каталога, что и
 * JSON-LD, — данные не дублируются в разметке. `CatalogBrowser` и клиентский
 * остров поиска обёрнуты в `Suspense`: оба читают `useSearchParams`, а маршрут
 * статический (`force-static`), поэтому Next требует границы; fallback'и
 * повторяют SSR-разметку и остаются в сыром HTML.
 *
 * Английский двойник — app/en/marketplace/page.tsx; тексты — в
 * components/marketplace/copy.ts.
 */
const copy = marketplaceCopy('ru');

/**
 * Каталог для структурированных данных. Если БД недоступна (локальная сборка,
 * CI без Supabase), отдаём файловый сид — он же fallback каталога: страница не
 * должна оставаться без товаров в JSON-LD из-за сетевой ошибки.
 *
 * `revalidate` держит снимок свежим на Render: цены в JSON-LD не отстают от
 * каталога дольше пяти минут.
 */
export const revalidate = 300;
/**
 * Снимок HTML (вместе с JSON-LD) собирается на билде и обновляется по ISR.
 * Без force-static запрос к Supabase помечает страницу динамической, и JSON-LD
 * уходил бы только в ответ на запрос — а живой ответ краулеру нужен сразу.
 */
export const dynamic = 'force-static';

async function loadCatalogForStructuredData(): Promise<MarketplaceCatalogItem[]> {
  try {
    return await listCatalog();
  } catch (error) {
    console.error(
      '[marketplace/page] catalog read failed, using file seed for JSON-LD:',
      error instanceof Error ? error.message : error,
    );
    return MARKETPLACE_SEED.filter(
      (product) => product.status === 'live' && product.tiers.some((tier) => tier.isActive),
    );
  }
}

export const metadata: Metadata = {
  ...buildMetadata({
    title: copy.meta.title,
    description: copy.meta.description,
    path: '/marketplace',
    languages: { ru: '/marketplace', en: '/en/marketplace', 'x-default': '/marketplace' },
  }),
};

export default async function MarketplacePage() {
  const products = await loadCatalogForStructuredData();

  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <MarketplaceJsonLd lang="ru" products={products} />
        <MarketplaceHero
          lang="ru"
          catalogCount={products.length}
          fromPriceUsd={lowestCatalogPrice(products)}
        />
        <Suspense fallback={<CatalogFallback lang="ru" />}>
          <CatalogBrowser lang="ru" />
        </Suspense>
        <MarketplaceSteps lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
