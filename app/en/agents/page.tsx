import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import CatalogBrowser from '@/components/marketplace/catalog-browser';
import { CatalogJsonLd } from '@/components/seo/catalog-json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';
import { listCatalog } from '@/lib/marketplace/catalog';

/**
 * `/en/agents` — the English twin of the agent catalog.
 *
 * The full catalog moved off the home page: the home page now shows a short
 * "Top agents" shelf, while search, category filters and sorting live here, the
 * way a store catalog works. Detail pages stay at `/en/agents/[slug]`.
 *
 * The catalog grid is a client component (public catalog API), but the ItemList
 * JSON-LD is server-rendered so prices and product URLs are in the raw HTML.
 */
export const metadata: Metadata = buildMetadata({
  title: 'AI agents catalog',
  description:
    'AI agents catalog: the scanner finds the problem on your site, the agent fixes it. Audit, marketing, support, sales and HR — prices, plans and limits before purchase.',
  path: '/en/agents',
  languages: { ru: '/agents', en: '/en/agents', 'x-default': '/agents' },
});

export default async function EnAgentsCatalogPage() {
  // Same loader as the storefront and the public API: the JSON-LD must never
  // drift from the cards. If the database is unavailable at build time, the
  // catalog falls back to the file seed instead of failing the build.
  const catalog = await listCatalog().catch(() => []);
  const total = catalog.length;

  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* Catalog header: breadcrumbs, H1 and the lead are the only copy before
            the filters. No hero and no glass: a store page should show products
            on the first screen. */}
        <section aria-labelledby="catalog-title" className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 pb-10 pt-8 sm:px-8 sm:pb-12 sm:pt-10">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
              <Link
                href="/en"
                className="rounded-[2px] transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
              >
                Home
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-agentos-ink">Agent catalog</span>
            </nav>

            <p className="mt-8 text-eyebrow uppercase text-agentos-subtle">/ Agent store</p>
            <h1
              id="catalog-title"
              className="mt-3 max-w-[820px] text-h2 font-semibold text-balance text-agentos-ink sm:text-h1"
            >
              AI agents catalog
            </h1>
            <p className="mt-4 max-w-[640px] text-body leading-[1.65] text-agentos-muted">
              The scanner finds the problem, the agent fixes it: ready-made digital employees for audit, marketing,
              support, sales and HR. Prices, plans and limits are visible before purchase; connecting an agent takes
              one business day.
            </p>

            <ul className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-caption text-agentos-muted">
              <li className="whitespace-nowrap">{total > 0 ? `${total} agents` : 'Agents in the catalog'}</li>
              <li className="whitespace-nowrap">No sign-up</li>
              <li className="whitespace-nowrap">Card or crypto</li>
              <li className="whitespace-nowrap">Dashboard access</li>
            </ul>
          </div>
        </section>

        {/* Search, categories, sorting and the card grid — the same component
            used by the detail pages. Suspense is required by `useSearchParams`. */}
        <Suspense fallback={<div className="border-b border-agentos-line py-20" />}>
          <CatalogBrowser lang="en" />
        </Suspense>

        {/* Raw-HTML ItemList: names, prices and product URLs stay crawlable
            without running client-side JavaScript. */}
        <CatalogJsonLd products={catalog} lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
