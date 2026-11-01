import type { Metadata } from 'next';
import InDevelopment from '@/components/in-development';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { devPage } from '@/lib/dev-pages';
import { buildMetadata } from '@/lib/meta';

/**
 * «Клиентский поток» — бывший Lead Gen System, живой SMB-оффер.
 *
 * Отдельного лендинга у продукта ещё нет, поэтому страница построена на общем
 * шаблоне заглушки, но статус у неё другой: продукт продаётся ($1,000 setup +
 * $100/мес), готовится только страница. Поэтому надзаголовок говорит «Страница
 * готовится», а не «В разработке» — статус страницы не должен читаться как
 * статус продукта.
 *
 * Запись реестра — lib/dev-pages.ts (там же RU/EN-тексты и цена). noindex и
 * отсутствие в sitemap: пока это не лендинг, индексировать нечего; как только
 * появится настоящая страница, она заберёт адрес и попадёт в карту сайта.
 */
const page = devPage('lead-gen');

export const metadata: Metadata = {
  ...buildMetadata({
    title: `${page.ru.title} — страница готовится`,
    description: page.ru.summary,
    path: '/lead-gen',
    languages: {
      ru: '/lead-gen',
      en: '/en/lead-gen',
      'x-default': '/lead-gen',
    },
  }),
  robots: { index: false, follow: true },
};

export default function LeadGenPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <InDevelopment
        lang="ru"
        section={page.section}
        title={page.ru.title}
        summary={page.ru.summary}
        status="Страница готовится"
      />
      <SiteFooter lang="ru" />
    </div>
  );
}
