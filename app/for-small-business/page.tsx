import type { Metadata } from 'next';

import { FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { solutionsCopy } from '@/components/solutions/copy';
import SolutionsLanding from '@/components/solutions/solutions-landing';
import { buildMetadata } from '@/lib/meta';

/**
 * RU-версия сегментного хаба малого бизнеса (2026-11-05).
 *
 * Раньше это был /solutions — единый хаб решений на все три сегмента. Когда
 * позиционирование свелось к «Agent OS + AI-агенты для бизнеса», хабы
 * развели по размеру бизнеса: этот адрес отвечает за SMB-оффер (сайт с
 * AI-консьержем, «Клиентский поток»), а средний и крупный сегменты живут на
 * /for-mid-market и /for-enterprise. Здесь же остаётся лестница уровней
 * (PricingLadder), поэтому с одного экрана видно, что предлагается выше.
 *
 * Заменил два лендинга, которые продавали одно и то же по частям: /system
 * (SMB-оффер «Система лидов») и /product (длинный лендинг студии). Оба адреса,
 * как и прежний /solutions, отдают 301 сюда — см. lib/agents-redirects.mjs.
 *
 * Канонический адрес пары — /for-small-business, английская копия живёт в
 * app/en/for-small-business; hreflang объявляет обе локали, а переключатель языка ведёт
 * между ними через switchLocalePath (/for-small-business/ → /en/for-small-business/), потому что
 * путь зарегистрирован в EN_BASE_ROUTES (lib/locale.ts).
 *
 * Страница серверная и без состояния: весь текст приходит из словаря
 * components/solutions/copy.ts, цены — из data/offers.ts и data/site.json.
 */
const copy = solutionsCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/for-small-business',
  languages: { ru: '/for-small-business', en: '/en/for-small-business', 'x-default': '/for-small-business' },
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
