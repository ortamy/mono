import type { Metadata } from 'next';
import OmnichannelLanding from '@/components/mid-market/omnichannel-landing';
import { omnichannelCopy } from '@/components/mid-market/omnichannel-copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * «Омниканальный ИИ» (Omnichannel AI) — RU-лендинг среднего бизнеса.
 *
 * 2026-11-04 страница вышла из реестра заглушек (lib/dev-pages.ts) последней:
 * вместо `<InDevelopment>` рендерится настоящий лендинг, страница индексируется
 * и входит в app/sitemap.ts парой с app/en/mid-market/customer-ai-team.
 * Словарь живёт в components/mid-market/omnichannel-copy.ts, поэтому RU и EN
 * копии не могут разъехаться по смыслу — маршрут выбирает язык, компонент
 * рендерит.
 *
 * Позиционирование — омниканальный фронт поддержки и продаж: один inbox для
 * WhatsApp, Telegram и сайта, ИИ-агент отвечает за 3 секунды, квалифицирует
 * лиды и передаёт менеджерам только готовые к покупке заявки. Цены совпадают с
 * каноном Agent OS и лендингом Revenue Engine: пилот $5,000, полное внедрение
 * — от $15,000.
 *
 * Раздел в логотипе подписан «mid-market» (lib/sections.ts), общая шапка и
 * подвал — те же, что на остальных публичных страницах.
 */
const copy = omnichannelCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/mid-market/customer-ai-team',
  languages: {
    ru: '/mid-market/customer-ai-team',
    en: '/en/mid-market/customer-ai-team',
    'x-default': '/mid-market/customer-ai-team',
  },
});

export default function CustomerAiTeamPage() {
  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <OmnichannelLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
