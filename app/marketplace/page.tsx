import type { Metadata } from 'next';
import MarketplaceLanding from '@/components/marketplace/landing';
import { marketplaceCopy } from '@/components/marketplace/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия лендинга Agent Marketplace (smoke test).
 *
 * Страница собрана как настоящий продуктовый лендинг, но продукта ещё нет:
 * каталог открывается по приглашениям, а единственное действие — форма листа
 * ожидания. Поэтому страница закрыта `robots: { index: false, follow: true }`:
 * в индекс не попадает пустая витрина, но ссылки и hreflang продолжают
 * работать. Английский двойник — app/en/marketplace/page.tsx.
 *
 * Тексты и карточки агентов — в components/marketplace/copy.ts, разметка — в
 * components/marketplace/landing.tsx.
 */
const copy = marketplaceCopy('ru');

export const metadata: Metadata = {
  ...buildMetadata({
    title: copy.meta.title,
    description: copy.meta.description,
    path: '/marketplace',
    languages: { ru: '/marketplace', en: '/en/marketplace', 'x-default': '/marketplace' },
  }),
  // Smoke test: страницу не индексируем, но ссылки и hreflang оставляем живыми.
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
        <MarketplaceLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
