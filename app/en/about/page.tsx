import type { Metadata } from 'next';
import AboutLanding from '@/components/about/about-landing';
import { aboutCopy } from '@/components/about/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/about — English copy of /about.
 *
 * Markup and classes come from the same server components (components/about);
 * only the locale dictionary changes. All internal links stay under /en/.
 */
const copy = aboutCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/about',
  languages: { ru: '/about', en: '/en/about', 'x-default': '/about' },
});

export default function EnAboutPage() {
  return (
    <div
      lang="en"
      className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <AboutLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
