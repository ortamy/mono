import type { Metadata } from 'next';
import OmnichannelLanding from '@/components/mid-market/omnichannel-landing';
import { omnichannelCopy } from '@/components/mid-market/omnichannel-copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * Omnichannel AI — the mid-market landing, EN twin of
 * app/mid-market/customer-ai-team.
 *
 * 2026-11-04 the page graduated from the in-development registry
 * (lib/dev-pages.ts): the shared `InDevelopment` notice is gone, the landing is
 * indexable and it is listed in app/sitemap.ts as a RU ↔ EN pair. Copy lives in
 * components/mid-market/omnichannel-copy.ts, so the pair cannot drift in
 * structure or meaning — the route only picks the language.
 *
 * The offer is the omnichannel support-and-sales front (one inbox for WhatsApp,
 * Telegram and the website, 3-second AI replies, qualification and a clean
 * handoff to the CRM); prices match the Agent OS canon the Revenue Engine
 * landing uses: pilot $5,000, full implementation from $15,000.
 *
 * The EN menu links only /en/* pages, so this file has to exist or the
 * mid-market column would point at a 404. Section label in the logo is
 * "mid-market" (lib/sections.ts); header and footer are the shared chrome.
 */
const copy = omnichannelCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/mid-market/customer-ai-team',
  languages: {
    ru: '/mid-market/customer-ai-team',
    en: '/en/mid-market/customer-ai-team',
    'x-default': '/mid-market/customer-ai-team',
  },
});

export default function EnCustomerAiTeamPage() {
  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <OmnichannelLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
