import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * «Агентная система» — заглушка среднего бизнеса.
 *
 * Продукт ещё не собран, но пункт уже продаётся в меню (lib/header-nav.ts):
 * ссылка открывает честную страницу «В разработке» с CTA в /contact, а не 404.
 * Шаблон общий (components/in-development.tsx), тексты — lib/dev-pages.ts.
 *
 * noindex: это не лендинг, а плашка. У страницы есть EN-двойник, поэтому
 * hreflang объявляет обе локали — иначе английская копия конкурировала бы с
 * русской как дубль. В sitemap заглушки не входят (see tests/site-header).
 */
const page = devPage('agentic-system');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.ru.title} — в разработке`,
    description: page.ru.summary,
    path: '/mid-market/agentic-system',
    languages: {
      ru: '/mid-market/agentic-system',
      en: '/en/mid-market/agentic-system',
      'x-default': '/mid-market/agentic-system',
    },
  }),
  robots: { index: false, follow: true },
};

export default function AgenticSystemPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <InDevelopment
        lang="ru"
        section={page.section}
        title={page.ru.title}
        summary={page.ru.summary}
      />
      <SiteFooter lang="ru" />
    </div>
  );
}
