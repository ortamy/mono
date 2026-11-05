import type { Metadata } from 'next';

import IndustryLanding from '@/components/for-industry/industry-landing';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { industryOffer } from '@/data/industry-offers';
import { buildMetadata } from '@/lib/meta';

/**
 * Коммерческий лендинг AI-администратора для стоматологий.
 *
 * Появился 2026-11-05 вместе с разделением «Песочница / Коммерция»: пункт
 * «Для стоматологий» в навигации вёл на демо /demo/dental-house, и клиент
 * вместо оффера попадал на макет чужого сайта. Теперь демо живёт в витрине
 * /demo, а продаётся здесь: H1, цена и форма заявки.
 *
 * Тексты и цена — data/industry-offers.ts, разметка — общий
 * components/for-industry/industry-landing.tsx. Английской копии пока нет,
 * поэтому hreflang не объявляем: выдумывать пару на несуществующий URL нельзя.
 */
const offer = industryOffer('dental');

export const metadata: Metadata = buildMetadata({
  title: offer.meta.title,
  description: offer.meta.description,
  path: offer.path,
});

export default function ForDentalPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={offer.faq} id="mono-industry-faq-dental" />
        <IndustryLanding offer={offer} />
      </main>

      <SiteFooter />
    </div>
  );
}
