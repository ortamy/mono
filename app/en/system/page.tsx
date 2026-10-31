import type { Metadata } from 'next';

import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { systemCopy } from '@/components/system/copy';
import SystemLanding from '@/components/system/system-landing';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of the /system landing (the primary SMB "Lead Generation System"
 * offer: website + AI concierge + Telegram alerts).
 *
 * Same component tree as the canonical RU page; only the copy dictionary
 * changes. The language switcher resolves this pair through EN_BASE_ROUTES in
 * lib/locale.ts, so /system/ → /en/system/ and back stay on the same page.
 */
const copy = systemCopy('en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/system',
  languages: { ru: '/system', en: '/en/system', 'x-default': '/system' },
});

export default function EnSystemPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} id="mono-faq-jsonld-en" />
        <SystemLanding lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
