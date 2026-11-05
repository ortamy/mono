import type { Metadata } from 'next';

import CatalogBrowser from '@/components/marketplace/catalog-browser';
import CatalogHero from '@/components/marketplace/catalog-hero';
import { MarketplaceSteps } from '@/components/marketplace/marketplace-sections';
import { marketplaceCopy } from '@/components/marketplace/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия витрины Agent Marketplace.
 *
 * Страница — каталог, а не лендинг листа ожидания: hero, поиск с фильтрами,
 * полка «Рекомендуемые» и сетка карточек. Данные тянет клиентский
 * `CatalogBrowser` из `GET /api/marketplace/catalog` (единственный источник —
 * API, не seed).
 *
 * Секции «Ранний доступ» больше нет: магазин продаёт. Заявка живёт там, где у
 * товара нет цены, — в карточке и в модалке («Оставить заявку»), а не отдельным
 * блоком в конце страницы.
 *
 * `robots: noindex` сохранён осознанно: решение владельца — запускаем магазин
 * без SEO-этапа. Индексирование и sitemap включаются отдельной задачей, когда
 * цены и состав каталога устоятся.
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
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
