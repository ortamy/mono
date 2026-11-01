import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * «Growth AI Team» — заглушка среднего бизнеса.
 *
 * Один шаблон на все четыре новых продукта: h1 и описание берутся из
 * lib/dev-pages.ts, поэтому RU- и EN-версии не могут разъехаться по смыслу.
 * EN-двойник — app/en/mid-market/growth-ai-team.
 *
 * noindex: страница временная, индексировать нечего. Ссылка из меню при этом
 * остаётся рабочей — 404 клиент не увидит.
 */
const page = devPage('growth-ai-team');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.ru.title} — в разработке`,
    description: page.ru.summary,
    path: '/mid-market/growth-ai-team',
    languages: {
      ru: '/mid-market/growth-ai-team',
      en: '/en/mid-market/growth-ai-team',
      'x-default': '/mid-market/growth-ai-team',
    },
  }),
  robots: { index: false, follow: true },
};

export default function GrowthAiTeamPage() {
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
