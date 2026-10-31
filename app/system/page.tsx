import type { Metadata } from 'next';

import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { systemCopy } from '@/components/system/copy';
import SystemLanding from '@/components/system/system-landing';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия лендинга «Система лидов» — основной SMB-оффер: сайт + AI-консьерж
 * + уведомления в Telegram. Канонический адрес пары: EN-копия живёт в
 * app/en/system, hreflang объявляет обе локали, а переключатель языка ведёт
 * между ними через switchLocalePath (/system/ → /en/system/).
 */
const copy = systemCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/system',
  languages: { ru: '/system', en: '/en/system', 'x-default': '/system' },
});

export default function SystemPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} />
        <SystemLanding lang="ru" />
      </main>

      <SiteFooter />
    </div>
  );
}
