import type { Metadata } from 'next';

import PartnerLanding from '@/components/partners/partner-landing';
import { PARTNER_COPY } from '@/components/partners/partner-copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/partners — английский двойник /partners.
 *
 * Появился вместе с переходом программы на три high-ticket уровня: до этого
 * раздела не было, и переключатель языка с /partners честно уводил на
 * /en/under-construction. Теперь это самостоятельная страница: тот же
 * `PartnerLanding`, но с `lang="en"`, английским копирайтом и английским
 * подвалом. Обе версии объявляют друг друга через hreflang.
 *
 * Вход и кабинет партнёра остаются русскими (/partners/login,
 * /partners/dashboard) — это отдельный авторизованный продукт.
 */
export const metadata: Metadata = buildMetadata({
  title: PARTNER_COPY.en.meta.title,
  description: PARTNER_COPY.en.meta.description,
  path: '/en/partners',
  languages: { ru: '/partners', en: '/en/partners', 'x-default': '/partners' },
});

export default function EnPartnersPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <PartnerLanding lang="en" />
      <SiteFooter lang="en" />
    </div>
  );
}
