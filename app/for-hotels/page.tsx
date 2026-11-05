import type { Metadata } from 'next';

import IndustryLanding from '@/components/for-industry/industry-landing';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { industryOffer } from '@/data/industry-offers';
import { buildMetadata } from '@/lib/meta';

/**
 * Коммерческий лендинг AI-консьержа для отелей.
 *
 * Появился 2026-11-05 вместе с разделением «Песочница / Коммерция»: пункт
 * «Для отелей» в навигации вёл на демо /demo/hotel, и клиент вместо оффера
 * попадал на макет. Теперь демо живёт в витрине /demo, а продаётся здесь:
 * бронирования, ответы гостям 24/7, цена и форма заявки.
 *
 * Адрес /for-hotels (множественное число) выбран заказчиком; CTA ведёт в
 * /contact?plan=hotel — в query стоит сегмент, а не slug страницы.
 *
 * Тексты и цена — data/industry-offers.ts, разметка — общий
 * components/for-industry/industry-landing.tsx. Английской копии пока нет,
 * поэтому hreflang не объявляем.
 */
const offer = industryOffer('hotels');

export const metadata: Metadata = buildMetadata({
  title: offer.meta.title,
  description: offer.meta.description,
  path: offer.path,
});

export default function ForHotelsPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={offer.faq} id="mono-industry-faq-hotels" />
        <IndustryLanding offer={offer} />
      </main>

      <SiteFooter />
    </div>
  );
}
