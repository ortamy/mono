import type { Metadata } from 'next';

import PartnerLanding from '@/components/partners/partner-landing';
import { PARTNER_COPY } from '@/components/partners/partner-copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * /partners — партнёрская программа: три high-ticket уровня.
 *
 * Страница тонкая: тело и копирайт лежат в `components/partners/partner-landing`
 * и `partner-copy`, чтобы английская копия `/en/partners` была той же вёрсткой,
 * а не вторым независимым файлом. Здесь только метаданные, локаль и общий хром
 * (шапка/подвал), чтобы обе страницы не дублировали его внутри тела.
 *
 * Кабинет /partners/dashboard и вход /partners/login закрыты noindex и в
 * sitemap не входят: данные партнёра живут за авторизацией.
 */
export const metadata: Metadata = buildMetadata({
  title: PARTNER_COPY.ru.meta.title,
  description: PARTNER_COPY.ru.meta.description,
  path: '/partners',
  languages: { ru: '/partners', en: '/en/partners', 'x-default': '/partners' },
});

export default function PartnersPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <PartnerLanding lang="ru" />
      <SiteFooter lang="ru" />
    </div>
  );
}
