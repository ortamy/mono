import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * Growth AI Team — the mid-market placeholder, EN twin of
 * app/mid-market/growth-ai-team.
 *
 * The EN menu links only /en/* pages, so this file has to exist or the column
 * would point at a 404. The shared template renders the "in development" notice
 * and the /en/contact CTA; copy comes from lib/dev-pages.ts.
 *
 * noindex: the placeholder is temporary and must not enter the index or the
 * sitemap (see tests/site-header.test.mts).
 */
const page = devPage('growth-ai-team');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.en.title} — in development`,
    description: page.en.summary,
    path: '/en/mid-market/growth-ai-team',
    languages: {
      ru: '/mid-market/growth-ai-team',
      en: '/en/mid-market/growth-ai-team',
      'x-default': '/mid-market/growth-ai-team',
    },
  }),
  robots: { index: false, follow: true },
};

export default function EnGrowthAiTeamPage() {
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
