import type { Metadata } from 'next';
import RevenueLanding from '@/components/mid-market/revenue-landing';
import { revenueCopy } from '@/components/mid-market/revenue-copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * Revenue Engine — the mid-market landing, EN twin of
 * app/mid-market/growth-ai-team.
 *
 * 2026-11-04 the page graduated from the in-development registry
 * (lib/dev-pages.ts): the shared `InDevelopment` notice is gone, the landing is
 * indexable and it is listed in app/sitemap.ts as a RU ↔ EN pair. Copy lives in
 * components/mid-market/revenue-copy.ts, so the pair cannot drift in structure
 * or meaning — the route only picks the language.
 *
 * The offer is the inbound sales engine (qualification, follow-up, meeting
 * booking); the menu label "Revenue Engine" is unchanged. Prices match the
 * Agent OS offer: pilot $5,000, full implementation from $15,000.
 *
 * The EN menu links only /en/* pages, so this file has to exist or the
 * mid-market column would point at a 404. Section label in the logo is
 * "mid-market" (lib/sections.ts); header and footer are the shared chrome.
 */
const copy = revenueCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/mid-market/growth-ai-team',
  languages: {
    ru: '/mid-market/growth-ai-team',
    en: '/en/mid-market/growth-ai-team',
    'x-default': '/mid-market/growth-ai-team',
  },
});

export default function EnGrowthAiTeamPage() {
  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <RevenueLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
