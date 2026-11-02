import type { Metadata } from 'next';
import ArgusLanding from '@/components/argus/landing';
import { argusCopy } from '@/components/argus/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * A.R.G.U.S. — the EN twin of app/enterprise/argus.
 *
 * Sits inside the /en/enterprise section: lib/sections.ts labels it "argus", so
 * the logo says where you are instead of the generic "enterprise".
 *
 * Indexed product landing, paired with the RU canonical. All visible strings
 * live in components/argus/copy.ts; the contact CTA stays English (/en/contact)
 * to keep the promise of the /en prefix.
 */
const copy = argusCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/enterprise/argus',
  languages: {
    ru: '/enterprise/argus',
    en: '/en/enterprise/argus',
    'x-default': '/enterprise/argus',
  },
});

export default function EnArgusPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <ArgusLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
