import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * A.R.G.U.S. — the enterprise placeholder, EN twin of app/enterprise/argus.
 *
 * Sits inside the /en/enterprise section: lib/sections.ts labels it "argus", so
 * the logo says where you are instead of the generic "enterprise". The back
 * link returns to Custom Architecture (/en/enterprise), the section landing.
 *
 * noindex: no landing yet, so no sitemap entry and no index. The contact CTA
 * stays English (/en/contact) to keep the promise of the /en prefix.
 */
const page = devPage('argus');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.en.title} — in development`,
    description: page.en.summary,
    path: '/en/enterprise/argus',
    languages: {
      ru: '/enterprise/argus',
      en: '/en/enterprise/argus',
      'x-default': '/enterprise/argus',
    },
  }),
  robots: { index: false, follow: true },
};

export default function EnArgusPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <InDevelopment
        lang="en"
        section={page.section}
        title={page.en.title}
        summary={page.en.summary}
        backHref="/en/enterprise"
        backLabel="Custom Architecture"
      />
      <SiteFooter lang="en" />
    </div>
  );
}
