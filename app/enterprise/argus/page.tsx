import type { Metadata } from 'next';
import ArgusLanding from '@/components/argus/landing';
import { argusCopy } from '@/components/argus/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * «A.R.G.U.S.» — лендинг безопасности ИИ для крупного бизнеса.
 *
 * Живёт внутри /enterprise: раздел уже продаёт Custom Architecture, а
 * A.R.G.U.S. — отдельный продукт безопасности поверх Agent OS. lib/sections.ts
 * подписывает страницу «argus», поэтому в логотипе видно, где вы находитесь.
 *
 * EN-двойник — app/en/enterprise/argus. Пара индексируется и входит в sitemap;
 * тексты RU/EN лежат в components/argus/copy.ts, разметка общая. CTA ведёт в
 * /contact: заявку на аудит разбирает человек, а не бот.
 */
const copy = argusCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/enterprise/argus',
  languages: {
    ru: '/enterprise/argus',
    en: '/en/enterprise/argus',
    'x-default': '/enterprise/argus',
  },
});

export default function ArgusPage() {
  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <ArgusLanding lang="ru" />
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
