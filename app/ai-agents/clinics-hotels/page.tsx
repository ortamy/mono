import type { Metadata } from 'next';
import AgenticLanding from '@/components/agentic/agentic-landing';
import { agenticCopy } from '@/components/agentic/copy';
import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия кампанийного лендинга Agentic AI.
 *
 * Это канонический адрес пары: английская копия живёт в app/en/ai-agents/clinics-hotels,
 * hreflang объявляет обе локали, а переключатель языка ведёт между ними
 * через switchLocalePath (/ai-agents/clinics-hotels/ → /en/ai-agents/clinics-hotels/).
 */
const copy = agenticCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/ai-agents/clinics-hotels',
  languages: { ru: '/ai-agents/clinics-hotels', en: '/en/ai-agents/clinics-hotels', 'x-default': '/ai-agents/clinics-hotels' },
});

export default function AgenticPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} />
        <AgenticLanding lang="ru" />
      </main>

      <SiteFooter />
    </div>
  );
}
