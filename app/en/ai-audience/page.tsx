import type { Metadata } from 'next';
import AiAudienceLanding from '@/components/ai-audience/landing';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { aiAudienceCopy } from '@/data/ai-audience';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of the AI Audience product landing.
 *
 * Same component tree as /ai-audience; only the copy dictionary changes. The
 * language switcher resolves this pair through EN_BASE_ROUTES in lib/locale.ts,
 * so /ai-audience/ → /en/ai-audience/ and back stay on the same product page.
 *
 * The page is noindex while the paid tiers have no backend: an indexed product
 * page is a promise a buyer checks in ten minutes. The free SMB concierge is a
 * different product and stays indexed on /concierge.
 */
const copy = aiAudienceCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/ai-audience',
  languages: { ru: '/ai-audience', en: '/en/ai-audience', 'x-default': '/ai-audience' },
  robots: { index: false, follow: true },
});

export default function EnAiAudiencePage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} id="mono-faq-jsonld-en" />
        <AiAudienceLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
