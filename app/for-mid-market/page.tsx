import type { Metadata } from 'next';

import SegmentHub from '@/components/segment-hub/segment-hub';
import { segmentCopy } from '@/components/segment-hub/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия сегментного хаба среднего бизнеса.
 *
 * 2026-11-05 заменил единый /solutions: клиент приходит из поиска на «AI-агенты
 * для среднего бизнеса», а не на абстрактный хаб решений, поэтому у сегмента
 * свой адрес, свой первый экран и свои продукты (Agent OS, Движок выручки,
 * Омниканальный ИИ, AI Audience). Старый /solutions отдаёт 301 на
 * /for-small-business — см. lib/agents-redirects.mjs.
 *
 * Пивот позиционирования 2026-11-05: хаб продаёт «ИИ-консалтинг» — высокий чек,
 * стратегия и внедрение. Первыми идут услуги AX-внедрение и CRO-оптимизация,
 * дальше платформа Agent OS и продукты сегмента; шапка ведёт сюда строкой
 * «ИИ-консалтинг» вместо «ИИ-аудита», который остался лид-магнитом SMB.
 *
 * Пара живёт в app/en/for-mid-market. Раскладка общая (SegmentHub), словарь —
 * components/segment-hub/copy.ts, цены — data/offers.ts через PricingLadder.
 */
const copy = segmentCopy('mid-market', 'ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/for-mid-market',
  languages: {
    ru: '/for-mid-market',
    en: '/en/for-mid-market',
    'x-default': '/for-mid-market',
  },
});

export default function ForMidMarketPage() {
  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <SegmentHub segment="mid-market" lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
