import type { Metadata } from 'next';

import SegmentHub from '@/components/segment-hub/segment-hub';
import { segmentCopy } from '@/components/segment-hub/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия сегментного хаба крупного бизнеса.
 *
 * Продукты сегмента: Enterprise OS (мульти-агентные сети, HITL, SLA),
 * Custom Architecture (/enterprise, от $100,000) и A.R.G.U.S. (/enterprise/
 * argus). Хаб не заменяет их лендинги, а собирает вход: из поиска по «AI-агенты
 * для крупного бизнеса» клиент попадает на обзор, а не на страницу одного
 * продукта.
 *
 * Пивот позиционирования 2026-11-05: хаб подписан «ИИ-консалтинг» — шапка ведёт
 * сюда вместо «ИИ-аудита». Поэтому первыми карточками идут услуги (ИИ-стратегия
 * и AX-внедрение), а платформа и безопасность — после них.
 *
 * Пара живёт в app/en/for-enterprise; раскладка общая (SegmentHub).
 */
const copy = segmentCopy('enterprise', 'ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/for-enterprise',
  languages: {
    ru: '/for-enterprise',
    en: '/en/for-enterprise',
    'x-default': '/for-enterprise',
  },
});

export default function ForEnterprisePage() {
  return (
    <div
      lang="ru"
      className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased"
    >
      <SiteHeader />

      <main id="main-content">
        <SegmentHub segment="enterprise" lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
