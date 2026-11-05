import type { Metadata } from 'next';

import CatalogBrowser from '@/components/marketplace/catalog-browser';
import CatalogHero from '@/components/marketplace/catalog-hero';
import { MarketplaceSteps, MarketplaceWaitlist } from '@/components/marketplace/marketplace-sections';
import { marketplaceCopy } from '@/components/marketplace/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN version of the Agent Marketplace storefront.
 *
 * The catalog is fetched by the client component from
 * `GET /api/marketplace/catalog`; no visible string is inlined here — every
 * label comes from components/marketplace/copy.ts, so this file stays free of
 * Cyrillic outside comments (tests/en-pages.test.mts).
 *
 * It is still noindex: the public catalog returns an empty list until the owner
 * approves prices and flips products to `live`. `follow: true` keeps the Russian
 * twin and the shared site chrome crawlable.
 */
const copy = marketplaceCopy('en');

export const metadata: Metadata = {
  ...buildMetadata({
    title: copy.meta.title,
    description: copy.meta.description,
    path: '/en/marketplace',
    languages: { ru: '/marketplace', en: '/en/marketplace', 'x-default': '/marketplace' },
  }),
  robots: { index: false, follow: true },
};

export default function EnMarketplacePage() {
  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <CatalogHero lang="en" />
        <CatalogBrowser lang="en" />
        <MarketplaceSteps lang="en" />
        <MarketplaceWaitlist lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
