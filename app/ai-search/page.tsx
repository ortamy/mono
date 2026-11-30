import type { Metadata } from 'next';
import LeadGenLanding from '@/components/lead-gen/landing';
import { AiSearchServiceJsonLd, FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import WebMcpAeoAuditTool from '@/components/webmcp/aeo-audit-tool';
import { leadGenCopy } from '@/data/lead-gen';
import { buildMetadata } from '@/lib/meta';
import { webmcpEnabled } from '@/lib/webmcp/enabled';

/**
 * AI Search (AEO) — канонический русский лендинг продукта.
 *
 * Маршрут /ai-search сохранён исторически (бывший Lead Gen System), но это уже
 * не заглушка: аудит, оптимизация и продвижение бизнеса в AI-поиске продаются
 * как настоящий продукт, поэтому страница индексируется (без noindex) и
 * объявлена парой с /en/ai-search в app/sitemap.ts.
 *
 * Английская копия живёт в app/en/ai-search; hreflang объявляет обе локали, а
 * переключатель языка ведёт между ними через lib/locale.ts. Тексты и тарифы —
 * в data/lead-gen.ts, разметка — в components/lead-gen/landing.
 */
const copy = leadGenCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  // Превью в мессенджерах — вопрос клиента и одно действие, без цен и слова
  // AEO: в холодном аутриче ссылка открывается как проверка «рекомендует ли
  // ChatGPT мой бизнес», а не как обзор пакетов.
  ogTitle: 'Узнайте, рекомендует ли ChatGPT ваш бизнес',
  ogDescription: 'Бесплатная проверка видимости сайта в нейросетях за 10 секунд',
  path: '/ai-search',
  languages: { ru: '/ai-search', en: '/en/ai-search', 'x-default': '/ai-search' },
});

export default function LeadGenPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} />
        <AiSearchServiceJsonLd lang="ru" />
        <LeadGenLanding lang="ru" />
        {/* WebMCP: экспозиция сканера агентам браузера. Включается серверным
            флагом WEBMCP_ENABLED (см. lib/webmcp/enabled.ts) — пока
            спецификация в origin trial, инструмент не должен появляться у всех.
            Компонент ничего не рисует и снимает регистрацию при уходе со
            страницы; сам скан выполняет виджет аудита, а не инструмент. */}
        {webmcpEnabled() ? <WebMcpAeoAuditTool /> : null}
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
