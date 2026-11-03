import type { Metadata } from 'next';
import LeadGenLanding from '@/components/lead-gen/landing';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { leadGenCopy } from '@/data/lead-gen';
import { buildMetadata } from '@/lib/meta';

/**
 * AI Search (AEO) — канонический русский лендинг продукта.
 *
 * Маршрут /lead-gen сохранён исторически (бывший Lead Gen System), но это уже
 * не заглушка: аудит, оптимизация и продвижение бизнеса в AI-поиске продаются
 * как настоящий продукт, поэтому страница индексируется (без noindex) и
 * объявлена парой с /en/lead-gen в app/sitemap.ts.
 *
 * Английская копия живёт в app/en/lead-gen; hreflang объявляет обе локали, а
 * переключатель языка ведёт между ними через lib/locale.ts. Тексты и тарифы —
 * в data/lead-gen.ts, разметка — в components/lead-gen/landing.
 */
const copy = leadGenCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/lead-gen',
  languages: { ru: '/lead-gen', en: '/en/lead-gen', 'x-default': '/lead-gen' },
});

export default function LeadGenPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} />
        <LeadGenLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
