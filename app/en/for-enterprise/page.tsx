import type { Metadata } from 'next';

import SegmentHub from '@/components/segment-hub/segment-hub';
import { segmentCopy } from '@/components/segment-hub/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN-двойник сегментного хаба крупного бизнеса.
 *
 * У /en нет общего layout, поэтому шапку и подвал рендерит сама страница.
 * Внутренние ссылки — только на /en/*-адреса.
 *
 * Pivot 2026-11-05: the hub sells AI consulting. The EN header leads here with
 * "AI Consulting" instead of "AI Audit".
 */
const copy = segmentCopy('enterprise', 'en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/for-enterprise',
  languages: {
    ru: '/for-enterprise',
    en: '/en/for-enterprise',
    'x-default': '/for-enterprise',
  },
});

export default function EnForEnterprisePage() {
  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <SegmentHub segment="enterprise" lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
