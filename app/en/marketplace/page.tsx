import type { Metadata } from 'next';
import MarketplaceLanding from '@/components/marketplace/landing';
import { marketplaceCopy } from '@/components/marketplace/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN version of the Agent Marketplace smoke-test landing.
 *
 * The catalog is not built yet: three placeholder agents and a waitlist form.
 * The page is therefore noindex but stays crawlable (`follow: true`) so the
 * Russian twin and the shared site chrome keep working. Russian twin:
 * app/marketplace/page.tsx. Every visible string lives in
 * components/marketplace/copy.ts; this file must stay free of Cyrillic outside
 * comments (tests/en-pages.test.mts).
 */
const copy = marketplaceCopy('en');

export const metadata: Metadata = {
  ...buildMetadata({
    title: copy.meta.title,
    description: copy.meta.description,
    path: '/en/marketplace',
    languages: { ru: '/marketplace', en: '/en/marketplace', 'x-default': '/marketplace' },
  }),
  // Smoke test: keep the empty waitlist page out of the index.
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
        <MarketplaceLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
