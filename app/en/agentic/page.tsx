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
 * Same component tree and layout as /agentic; only the copy dictionary changes.
 * The language switcher resolves this pair through EN_BASE_ROUTES in
 * lib/locale.ts, so /agentic/ → /en/agentic/ and back stay on the same page.
 */
const copy = agenticCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/agentic',
  languages: { ru: '/agentic', en: '/en/agentic', 'x-default': '/agentic' },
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
