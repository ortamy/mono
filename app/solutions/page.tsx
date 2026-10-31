import type { Metadata } from 'next';

import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { solutionsCopy } from '@/components/solutions/copy';
import SolutionsLanding from '@/components/solutions/solutions-landing';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия единого хаба решений: сайт с AI-консьержем, Agent OS и Enterprise
 * на одной странице. Заменил два лендинга, которые продавали одно и то же
 * по частям: /system (SMB-оффер «Система лидов») и /product (длинный лендинг
 * студии). Оба адреса отдают 301 сюда — см. lib/agents-redirects.mjs.
 *
 * Канонический адрес пары — /solutions, английская копия живёт в
 * app/en/solutions; hreflang объявляет обе локали, а переключатель языка ведёт
 * между ними через switchLocalePath (/solutions/ → /en/solutions/), потому что
 * путь зарегистрирован в EN_BASE_ROUTES (lib/locale.ts).
 *
 * Страница серверная и без состояния: весь текст приходит из словаря
 * components/solutions/copy.ts, цены — из data/offers.ts и data/site.json.
 */
const copy = solutionsCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/solutions',
  languages: { ru: '/solutions', en: '/en/solutions', 'x-default': '/solutions' },
});

export default function SolutionsPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <FaqJsonLd items={copy.faq.items} />
        <SolutionsLanding lang="ru" />
      </main>

      <SiteFooter />
    </div>
  );
}
