import type { Metadata } from 'next';
import EnterpriseLanding from '@/components/enterprise/enterprise-landing';
import { enterpriseCopy } from '@/components/enterprise/copy';
import { EnterpriseFooter } from '@/components/enterprise/ui';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * English-only enterprise landing page.
 *
 * The public route stays /enterprise (not /en/enterprise) because it is a
 * standalone outbound campaign target. `langFromPathname` and the proxy resolve
 * this route to `en`, so the root layout emits `<html lang="en">`; the local
 * `lang="en"` keeps the subtree explicit and survives static export, where the
 * proxy header is absent.
 *
 * The page renders the shared `SiteHeader`, like /agent-os does: the burger
 * menu, locale switch and theme toggle are part of the site chrome and must not
 * disappear on a landing page. The section label comes from lib/sections.ts, so
 * the logo reads «mono. / enterprise» without the page passing props.
 *
 * `og:locale` is overridden to en_US: buildMetadata derives it from the path
 * prefix, and /enterprise has no /en prefix.
 */
const baseMetadata = buildMetadata({
  title: enterpriseCopy.meta.title,
  description: enterpriseCopy.meta.description,
  path: '/enterprise',
});

export const metadata: Metadata = {
  ...baseMetadata,
  openGraph: {
    ...baseMetadata.openGraph,
    locale: 'en_US',
  },
};

export default function EnterprisePage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <EnterpriseLanding />
      </main>

      <EnterpriseFooter />
    </div>
  );
}
