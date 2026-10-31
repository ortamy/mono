import type { Metadata } from 'next';
import EnterpriseLanding from '@/components/enterprise/enterprise-landing';
import { enterpriseCopy } from '@/components/enterprise/copy';
import { EnterpriseFooter } from '@/components/enterprise/ui';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN version of the enterprise landing page.
 *
 * /enterprise is the canonical RU route and /en/enterprise is its English twin,
 * matching the /agent-os and /agentic pairs. Both routes declare hreflang for
 * each other, so the pair is discoverable without relying on the locale switch.
 *
 * The page renders the shared `SiteHeader`, like /agent-os does: the burger
 * menu, locale switch and theme toggle are part of the site chrome and must not
 * disappear on a landing page. The section label comes from lib/sections.ts, so
 * the logo reads «mono. / enterprise» without the page passing props.
 */
const copy = enterpriseCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/enterprise',
  languages: { ru: '/enterprise', en: '/en/enterprise', 'x-default': '/enterprise' },
});

export default function EnEnterprisePage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <EnterpriseLanding lang="en" />
      </main>

      <EnterpriseFooter lang="en" />
    </div>
  );
}
