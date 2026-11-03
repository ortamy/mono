import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * «Омниканальный консьерж» — заглушка среднего бизнеса.
 *
 * Пункт меню уже ведёт сюда: до лендинга страница честно говорит «в
 * разработке» и уводит в форму /contact. Тексты — lib/dev-pages.ts, шаблон —
 * components/in-development.tsx, EN-двойник — app/en/mid-market/customer-ai-team.
 *
 * noindex и отсутствие в sitemap: тонкая страница не должна индексироваться,
 * пока не станет настоящим лендингом.
 */
const page = devPage('customer-ai-team');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.ru.title} — в разработке`,
    description: page.ru.summary,
    path: '/mid-market/customer-ai-team',
    languages: {
      ru: '/mid-market/customer-ai-team',
      en: '/en/mid-market/customer-ai-team',
      'x-default': '/mid-market/customer-ai-team',
    },
  }),
  robots: { index: false, follow: true },
};

export default function CustomerAiTeamPage() {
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
