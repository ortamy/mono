import type { Metadata } from 'next';

import SegmentHub from '@/components/segment-hub/segment-hub';
import { segmentCopy } from '@/components/segment-hub/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN-двойник сегментного хаба среднего бизнеса.
 *
 * У /en нет общего layout, поэтому шапку и подвал рендерит сама страница — как
 * остальные английские страницы проекта. Ссылки внутри хаба ведут только на
 * /en/*-адреса (см. components/segment-hub/copy.ts): англоязычного клиента
 * нельзя уводить на русский лендинг.
 *
 * Pivot 2026-11-05: the hub sells AI consulting (high-ticket strategy and
 * implementation). The EN header leads here with "AI Consulting" instead of
 * "AI Audit", which stays the SMB lead magnet.
 */
const copy = segmentCopy('mid-market', 'en');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/en/for-mid-market',
  languages: {
    ru: '/for-mid-market',
    en: '/en/for-mid-market',
    'x-default': '/for-mid-market',
  },
});

export default function EnForMidMarketPage() {
  return (
    <div
      lang="en"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <SegmentHub segment="mid-market" lang="en" />
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
