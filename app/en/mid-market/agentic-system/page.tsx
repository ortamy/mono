import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * Agentic System is no longer a separate page.
 *
 * On 2026-11-03 the menu entry was retired and the product moved to the
 * Mid-market column as Agent OS (lib/header-nav.ts → /en/agent-os). The server
 * 301 lives in lib/agents-redirects.mjs through next.config.mjs.
 *
 * Why a stub instead of a deletion: the static export (GitHub Pages) cannot run
 * redirects() at all, so without this file the old URL would 404. Same pattern
 * as app/system/page.tsx and app/en/system/page.tsx: meta refresh + noindex,
 * canonical to the new address so a crawler that sees the stub before the 301
 * still treats /en/agent-os as the page.
 */
export const metadata: Metadata = {
  title: 'Agent OS',
  description:
    'Agentic System is now Agent OS: sales, support and internal agents in one control loop with action control and reporting.',
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/en/agent-os') },
};

export default function EnAgenticSystemPage() {
  return (
    <main
      lang="en"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content="0;url=/en/agent-os/" />
      <div className="max-w-[440px] text-center">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">This page moved</p>
        <h1 className="mt-3 text-[24px] font-semibold tracking-[-0.8px]">Now it is Agent OS</h1>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">
          Agentic System grew into Agent OS — the same mid-market product, now with its own landing
          page: sales and support agents in one control loop.
        </p>
        <Link
          href="/en/agent-os"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Open
        </Link>
      </div>
    </main>
  );
}
