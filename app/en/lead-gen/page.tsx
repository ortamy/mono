import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * Client Flow — the EN twin of app/lead-gen, the renamed Lead Gen System.
 *
 * The offer is live ($1,000 setup + $100/mo: turnkey website, AI concierge,
 * Telegram leads); only a dedicated landing page is still in progress. That is
 * why the eyebrow says "Page in progress" and not "In development" — the page
 * status must not be read as the product status.
 *
 * Copy and paths live in lib/dev-pages.ts, so the RU/EN pair cannot drift.
 * noindex: while this is a notice rather than a landing there is nothing to
 * index; the real page will replace it and join the sitemap.
 */
const page = devPage('lead-gen');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.en.title} — page in progress`,
    description: page.en.summary,
    path: '/en/lead-gen',
    languages: {
      ru: '/lead-gen',
      en: '/en/lead-gen',
      'x-default': '/lead-gen',
    },
  }),
  robots: { index: false, follow: true },
};

export default function EnLeadGenPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <InDevelopment
        lang="en"
        section={page.section}
        title={page.en.title}
        summary={page.en.summary}
        status="Page in progress"
      />
      <SiteFooter lang="en" />
    </div>
  );
}
