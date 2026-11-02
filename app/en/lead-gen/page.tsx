import type { Metadata } from 'next';
import LeadGenLanding from '@/components/lead-gen/landing';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { leadGenCopy } from '@/data/lead-gen';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of the AI Search (AEO) product landing.
 *
 * Same component tree as /lead-gen; only the copy dictionary changes. The page
 * is indexed: the AEO offer is a real product, not a placeholder, and both
 * /lead-gen and /en/lead-gen are declared as a language pair in app/sitemap.ts.
 *
 * The language switcher resolves this pair through lib/locale.ts, so
 * /lead-gen/ → /en/lead-gen/ and back stay on the same product page.
 */
const copy = leadGenCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/lead-gen',
  languages: { ru: '/lead-gen', en: '/en/lead-gen', 'x-default': '/lead-gen' },
});

export default function EnLeadGenPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} id="mono-faq-jsonld-en" />
        <LeadGenLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
