import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * Agentic System — the mid-market placeholder, EN twin of
 * app/mid-market/agentic-system.
 *
 * The menu already sells the product (lib/header-nav.ts), so the link must open
 * an honest "in development" page with a contact CTA instead of a 404. Copy
 * lives in lib/dev-pages.ts, the layout in components/in-development.tsx.
 *
 * noindex: this is a temporary notice, not a landing. hreflang still declares
 * both locales so the EN page never competes with the RU one as a duplicate.
 */
const page = devPage('agentic-system');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.en.title} — in development`,
    description: page.en.summary,
    path: '/en/mid-market/agentic-system',
    languages: {
      ru: '/mid-market/agentic-system',
      en: '/en/mid-market/agentic-system',
      'x-default': '/mid-market/agentic-system',
    },
  }),
  robots: { index: false, follow: true },
};

export default function EnAgenticSystemPage() {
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
