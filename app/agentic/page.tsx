import type { Metadata } from 'next';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { PAGE_DESCRIPTION, PAGE_TITLE } from '@/components/agentic/copy';
import FaqSection from '@/components/agentic/faq-section';
import FinalCta from '@/components/agentic/final-cta';
import Hero from '@/components/agentic/hero';
import MarketStatsSection from '@/components/agentic/market-stats-section';
import ProblemSection from '@/components/agentic/problem-section';
import SolutionSection from '@/components/agentic/solution-section';
import UseCasesSection from '@/components/agentic/use-cases-section';
import { OG_IMAGE } from '@/lib/meta';
import { assetUrl, canonicalPageUrl } from '@/lib/site';

/**
 * SEO for the campaign page.
 *
 * `absolute` is intentional: the root layout appends "| mono." through
 * `title.template`, and the specified title already contains the brand — a
 * plain string would ship "… | mono. | mono.".
 */
export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: PAGE_DESCRIPTION,
  // English keywords override the inherited Russian set from the root layout.
  keywords: [
    'autonomous AI agents',
    'agentic AI',
    'AI employees',
    'AI for B2B',
    'CRM AI integration',
    'AI booking agent',
  ],
  alternates: { canonical: canonicalPageUrl('/agentic') },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    type: 'website',
    url: canonicalPageUrl('/agentic'),
    siteName: 'mono.',
    locale: 'en_US',
    images: [
      {
        url: assetUrl(OG_IMAGE),
        width: 1200,
        height: 630,
        alt: 'mono. — autonomous AI agents for business',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [assetUrl(OG_IMAGE)],
  },
};

export default function AgenticPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <Hero />
        <ProblemSection />
        <SolutionSection />
        <UseCasesSection />
        <MarketStatsSection />
        <FaqSection />
        <FinalCta />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
