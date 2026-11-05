import type { Metadata } from 'next';

import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { solutionsCopy } from '@/components/solutions/copy';
import SolutionsLanding from '@/components/solutions/solutions-landing';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of the /for-small-business hub (turnkey website + AI concierge, Agent OS,
 * Enterprise). Same component tree as the canonical RU page; only the copy
 * dictionary and the link targets inside it change.
 *
 * The locale switcher resolves this pair through EN_BASE_ROUTES in lib/locale.ts,
 * so /for-small-business/ → /en/for-small-business/ and back stay on the same page. Demo links
 * point at the Russian demo sites on purpose: there are no English demo builds,
 * and the footer already sends English visitors to the same demos rather than to
 * a dead end (see components/site-footer.tsx).
 */
const copy = solutionsCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/for-small-business',
  languages: { ru: '/for-small-business', en: '/en/for-small-business', 'x-default': '/for-small-business' },
});

export default function EnSolutionsPage() {
  return (
    <div lang="en" className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} id="mono-faq-jsonld-en" />
        <SolutionsLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
