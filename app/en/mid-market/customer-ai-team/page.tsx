import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * Omnichannel Concierge — the mid-market placeholder, EN twin of
 * app/mid-market/customer-ai-team.
 *
 * One shared template keeps the RU and EN pages in sync: the title, summary
 * and section come from a single registry entry (lib/dev-pages.ts).
 *
 * noindex and not in the sitemap while the product has no landing. The contact
 * CTA goes to /en/contact, so a western visitor never lands on Russian text.
 */
const page = devPage('customer-ai-team');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.en.title} — in development`,
    description: page.en.summary,
    path: '/en/mid-market/customer-ai-team',
    languages: {
      ru: '/mid-market/customer-ai-team',
      en: '/en/mid-market/customer-ai-team',
      'x-default': '/mid-market/customer-ai-team',
    },
  }),
  robots: { index: false, follow: true },
};

export default function EnCustomerAiTeamPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <InDevelopment
        lang="en"
        section={page.section}
        title={page.en.title}
        summary={page.en.summary}
      />
      <SiteFooter lang="en" />
    </div>
  );
}
