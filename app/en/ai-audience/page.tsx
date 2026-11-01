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
 * The page is indexed: the free SMB tier is live, so noindex would hide a real
 * product page from search.
 */
const copy = aiAudienceCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/ai-audience',
  languages: { ru: '/ai-audience', en: '/en/ai-audience', 'x-default': '/ai-audience' },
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
