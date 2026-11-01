import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * «A.R.G.U.S.» — заглушка крупного бизнеса.
 *
 * Живёт внутри /enterprise: раздел уже существует (high-ticket лендинг
 * Custom Architecture), а продукт — следующий уровень. lib/sections.ts
 * подписывает страницу «argus», поэтому в логотипе видно, где вы находитесь,
 * а не общее «enterprise».
 *
 * EN-двойник — app/en/enterprise/argus. noindex: лендинга пока нет, в sitemap
 * заглушка не входит. CTA уводит в /contact — заявку разбирает человек.
 */
const page = devPage('argus');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.ru.title} — в разработке`,
    description: page.ru.summary,
    path: '/enterprise/argus',
    languages: {
      ru: '/enterprise/argus',
      en: '/en/enterprise/argus',
      'x-default': '/enterprise/argus',
    },
  }),
  robots: { index: false, follow: true },
};

export default function ArgusPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <InDevelopment
        lang="ru"
        section={page.section}
        title={page.ru.title}
        summary={page.ru.summary}
        backHref="/enterprise"
        backLabel="Custom Architecture"
      />
      <SiteFooter lang="ru" />
    </div>
  );
}
