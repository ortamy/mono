import type { Metadata } from 'next';
import AgenticLanding from '@/components/agentic/agentic-landing';
import { agenticCopy } from '@/components/agentic/copy';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of the Agentic AI campaign page.
 *
 * Same component tree and layout as /ai-agents/clinics-hotels; only the copy dictionary changes.
 * The language switcher resolves this pair through EN_BASE_ROUTES in
 * lib/locale.ts, so /ai-agents/clinics-hotels/ → /en/ai-agents/clinics-hotels/ and back stay on the same page.
 */
const copy = agenticCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/ai-agents/clinics-hotels',
  languages: { ru: '/ai-agents/clinics-hotels', en: '/en/ai-agents/clinics-hotels', 'x-default': '/ai-agents/clinics-hotels' },
});

export default function EnAgenticPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} id="mono-faq-jsonld-en" />
        <AgenticLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
