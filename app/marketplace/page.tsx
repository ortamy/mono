import type { Metadata } from 'next';

import CatalogBrowser from '@/components/marketplace/catalog-browser';
import CatalogHero from '@/components/marketplace/catalog-hero';
import { MarketplaceSteps, MarketplaceWaitlist } from '@/components/marketplace/marketplace-sections';
import { marketplaceCopy } from '@/components/marketplace/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия витрины Agent Marketplace.
 *
 * Страница — каталог, а не лендинг листа ожидания: hero, поиск с фильтрами и
 * сетка карточек. Данные тянет клиентский `CatalogBrowser` из
 * `GET /api/marketplace/catalog` (единственный источник — API, не seed).
 *
 * `robots: noindex` сохранён осознанно: публичный каталог сейчас отдаёт пустой
 * список, пока владелец не утвердил цены и не перевёл товары в `live`
 * (supabase/migrations/079/083). Пустая витрина не должна попадать в индекс,
 * но `follow: true` оставляет живыми ссылки и hreflang. Снять noindex и
 * добавить пару в sitemap — одна строка + app/sitemap.ts, когда каталог
 * откроется.
 *
 * Английский двойник — app/en/marketplace/page.tsx; тексты — в
 * components/marketplace/copy.ts.
 */
const copy = marketplaceCopy('ru');

export const metadata: Metadata = {
  ...buildMetadata({
    title: copy.meta.title,
    description: copy.meta.description,
    path: '/marketplace',
    languages: { ru: '/marketplace', en: '/en/marketplace', 'x-default': '/marketplace' },
  }),
  robots: { index: false, follow: true },
};

export default function MarketplacePage() {
  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <CatalogHero lang="ru" />
        <CatalogBrowser lang="ru" />
        <MarketplaceSteps lang="ru" />
        <MarketplaceWaitlist lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
