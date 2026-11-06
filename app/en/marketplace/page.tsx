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
 * EN version of the Agent Marketplace storefront.
 *
 * The catalog is fetched by the client component from
 * `GET /api/marketplace/catalog`; no visible string is inlined here — every
 * label comes from components/marketplace/copy.ts, so this file stays free of
 * Cyrillic outside comments (tests/en-pages.test.mts).
 *
 * The early-access section is gone: the store sells. A request lives where a
 * product has no price — in the card and in the product modal.
 *
 * It is no longer noindex: the storefront is open for indexing and joins the
 * sitemap as the `/marketplace` ↔ `/en/marketplace` pair. ItemList/Product
 * JSON-LD is built on the server from the same catalog, so names and prices are
 * in the raw HTML, not only in the client-side CatalogBrowser.
 *
 * The hero is centred like `/ai-search` and its search updates `?q=`; badge
 * numbers are derived from the same catalog as the JSON-LD. Both URL-reading
 * islands sit under Suspense because the route is `force-static`.
 */
const copy = marketplaceCopy('en');

export const revalidate = 300;
/** Prerender the HTML (and the JSON-LD inside it) at build time; ISR refreshes it. */
export const dynamic = 'force-static';

async function loadCatalogForStructuredData(): Promise<MarketplaceCatalogItem[]> {
  try {
    return await listCatalog();
  } catch (error) {
    console.error(
      '[en/marketplace/page] catalog read failed, using file seed for JSON-LD:',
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
    path: '/en/marketplace',
    languages: { ru: '/marketplace', en: '/en/marketplace', 'x-default': '/marketplace' },
  }),
};

export default async function EnMarketplacePage() {
  const products = await loadCatalogForStructuredData();

  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <MarketplaceJsonLd lang="en" products={products} />
        <MarketplaceHero
          lang="en"
          catalogCount={products.length}
          fromPriceUsd={lowestCatalogPrice(products)}
        />
        <Suspense fallback={<CatalogFallback lang="en" />}>
          <CatalogBrowser lang="en" />
        </Suspense>
        <MarketplaceSteps lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
