import type { Metadata } from 'next';
import RevenueLanding from '@/components/mid-market/revenue-landing';
import { revenueCopy } from '@/components/mid-market/revenue-copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * «Движок выручки» (Revenue Engine) — RU-лендинг среднего бизнеса.
 *
 * 2026-11-04 страница вышла из реестра заглушек (lib/dev-pages.ts): вместо
 * `<InDevelopment>` рендерится настоящий лендинг, страница индексируется и
 * входит в app/sitemap.ts парой с app/en/mid-market/growth-ai-team.
 * Словарь живёт в components/mid-market/revenue-copy.ts, поэтому RU и EN копии
 * не могут разъехаться по смыслу — маршрут выбирает язык, компонент рендерит.
 *
 * Позиционирование — входящий движок продаж (квалификация, фоллоу-ап, запись
 * встреч), а не growth-движок из старого описания заглушки; подпись в меню
 * «Движок выручки» при этом сохранена. Цены совпадают с оффером Agent OS:
 * пилот $5,000, полное внедрение — от $15,000.
 *
 * Раздел в логотипе подписан «mid-market» (lib/sections.ts), общая шапка и
 * подвал — те же, что на остальных публичных страницах.
 */
const copy = revenueCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/mid-market/growth-ai-team',
  languages: {
    ru: '/mid-market/growth-ai-team',
    en: '/en/mid-market/growth-ai-team',
    'x-default': '/mid-market/growth-ai-team',
  },
});

export default function GrowthAiTeamPage() {
  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <RevenueLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
