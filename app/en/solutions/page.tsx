import type { Metadata } from 'next';
import Link from 'next/link';

import { canonicalPageUrl } from '@/lib/site';

/**
 * Снятый адрес: /en/for-small-business (2026-11-05).
 *
 * Серверный 301 объявлен в lib/agents-redirects.mjs → positioningRedirects()
 * и подключается через next.config.mjs. Заглушка нужна статическому экспорту
 * (GitHub Pages): блокa redirects() там нет вовсе, и без этого файла старая
 * ссылка отдавала бы 404. Тот же приём, что в app/system/page.tsx:
 * meta refresh + noindex + canonical на новый адрес, чтобы краулер не считал
 * плашку отдельной страницей, даже если увидит её до 301.
 */
export const metadata: Metadata = {
  title: "Solutions have moved",
  description: "The single solutions hub became three: /en/for-small-business, /en/for-mid-market and /en/for-enterprise.",
  robots: { index: false, follow: false },
  alternates: { canonical: canonicalPageUrl('/en/for-small-business') },
};

export default function EnSolutionsRedirectStub() {
  return (
    <main
      lang="en"
      className="flex min-h-screen items-center justify-center bg-agentos-bg px-5 font-agentos text-agentos-ink antialiased"
    >
      <meta httpEquiv="refresh" content="0;url=/en/for-small-business/" />
      <div className="max-w-[440px] text-center">
        <p className="text-eyebrow uppercase text-agentos-faint">This page has moved</p>
        <h1 className="mt-3 text-h3-lg">Solutions are split by business size now</h1>
        <p className="mt-3 text-small text-agentos-muted">The single solutions hub became three: /en/for-small-business, /en/for-mid-market and /en/for-enterprise.</p>
        <Link
          href="/en/for-small-business"
          className="mt-6 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          Open
        </Link>
      </div>
    </main>
  );
}
