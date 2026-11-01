import type { Metadata } from 'next';
import AiAudienceLanding from '@/components/ai-audience/landing';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { aiAudienceCopy } from '@/data/ai-audience';
import { buildMetadata } from '@/lib/meta';

/**
 * AI Audience — канонический русский лендинг продукта.
 *
 * Английская копия живёт в app/en/ai-audience: hreflang объявляет обе локали,
 * переключатель языка ведёт между ними через EN_BASE_ROUTES в lib/locale.ts.
 *
 * Страница индексируется как настоящий продуктовый лендинг (не заглушка):
 * бесплатный тариф SMB уже работает, поэтому noindex здесь не ставим. Тексты и
 * тарифы — в data/ai-audience.ts, разметка — в components/ai-audience/landing.
 */
const copy = aiAudienceCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/ai-audience',
  languages: { ru: '/ai-audience', en: '/en/ai-audience', 'x-default': '/ai-audience' },
});

export default function AiAudiencePage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} />
        <AiAudienceLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
