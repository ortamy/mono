import type { Metadata } from 'next';
import EnterpriseOsLanding from '@/components/enterprise-os/landing';
import { enterpriseOsCopy } from '@/components/enterprise-os/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of /enterprise-os.
 *
 * The route owns the chrome (shared header and footer) exactly like
 * app/en/agent-os, so an English visitor never loses the menu, the language
 * switch or the theme toggle. Copy comes from the shared dictionary, so the
 * pair cannot drift.
 */
const copy = enterpriseOsCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/enterprise-os',
  languages: { ru: '/enterprise-os', en: '/en/enterprise-os', 'x-default': '/enterprise-os' },
});

export default function EnEnterpriseOsPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <EnterpriseOsLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
