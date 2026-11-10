import type { Metadata } from 'next';
import LeadGenLanding from '@/components/lead-gen/landing';
import { AiSearchServiceJsonLd, FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { leadGenCopy } from '@/data/lead-gen';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of the AI Search (AEO) product landing.
 *
 * Same component tree as /ai-search; only the copy dictionary changes. The page
 * is indexed: the AEO offer is a real product, not a placeholder, and both
 * /ai-search and /en/ai-search are declared as a language pair in app/sitemap.ts.
 *
 * The language switcher resolves this pair through lib/locale.ts, so
 * /ai-search/ → /en/ai-search/ and back stay on the same product page.
 */
const copy = leadGenCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  // Same social framing as /ai-search: the prospect's question, then one action.
  ogTitle: 'Find out if ChatGPT recommends your business',
  ogDescription: 'A free 10-second check of your site visibility in AI search',
  path: '/en/ai-search',
  languages: { ru: '/ai-search', en: '/en/ai-search', 'x-default': '/ai-search' },
});

export default function EnLeadGenPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} id="mono-faq-jsonld-en" />
        <AiSearchServiceJsonLd lang="en" id="mono-ai-search-service-en" />
        <LeadGenLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
