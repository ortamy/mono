import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * The English /en/system landing has been folded into the unified /en/for-small-business
 * hub, next to Agent OS and Enterprise.
 *
 * Same reasoning as the RU stub: the 301 lives in next.config.mjs, but the static
 * export (GitHub Pages) ships no redirects at all, so this page keeps the old URL
 * from 404-ing there. The English text stays English on purpose — an English URL
 * must not answer with Russian copy.
 */
export const metadata: Metadata = {
  title: 'Solutions have moved',
  description: 'The Lead System landing is now the first level of the solutions hub: website with an AI concierge, Agent OS and Enterprise.',
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/en/for-small-business') },
};

export default function EnSystemPage() {
  return (
    <main
      lang="en"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content="0;url=/en/for-small-business/" />
      <div className="max-w-[440px] text-center">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">Page moved</p>
        <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.8px]">Solutions are now in one place</h1>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">
          A website with an AI concierge, Agent OS for the mid-market and Enterprise architecture — on a single page.
        </p>
        <Link
          href="/en/for-small-business"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85"
        >
          Open solutions
        </Link>
      </div>
    </main>
  );
}
