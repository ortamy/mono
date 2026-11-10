'use client';

import type { AnalyticsCharts } from '@/lib/admin/analytics-types';

import { useAdminI18n } from '../i18n';
import { DemandByNicheChartCard } from './demand-by-niche';
import { MarginLinesChartCard } from './margin-lines';
import { RevenueByProductChartCard } from './revenue-by-product';

/**
 * Нижняя секция `/admin/analytics`: «Деньги и спрос».
 *
 * Стоит после системных блоков и до warnings: верх страницы отвечает «сколько
 * мы зарабатываем вообще» (KPI), низ — «из чего это состоит». Новые карточки не
 * сдвигают привычные KPI вверх.
 *
 * Здесь же честная оговорка про два источника денег: верхние KPI считаются по
 * живым подпискам, графики — по книге заказов. Без этой строки расхождение
 * читалось бы как баг.
 */
export function DeepAnalyticsSection({ analytics }: { analytics: AnalyticsCharts }) {
  const { t } = useAdminI18n();

  return (
    <section className="mt-8" aria-labelledby="admin-heading-deep">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-eyebrow uppercase text-agentos-subtle">{t.analytics.deepEyebrow}</p>
          <h3
            id="admin-heading-deep"
            className="mt-1 text-ui font-semibold text-agentos-ink"
          >
            {t.analytics.deepHeading}
          </h3>
          <p className="mt-0.5 text-meta text-agentos-muted">
            {t.analytics.deepSubtitle(analytics.revenueByProduct.windowDays)}
          </p>
        </div>
        <p className="max-w-[420px] text-meta leading-relaxed text-agentos-subtle">
          {t.analytics.deepLegacyNote}
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <RevenueByProductChartCard chart={analytics.revenueByProduct} className="lg:col-span-7" />
        <DemandByNicheChartCard chart={analytics.demandByNiche} className="lg:col-span-5" />
        <MarginLinesChartCard chart={analytics.margin} className="lg:col-span-12" />
      </div>
    </section>
  );
}
