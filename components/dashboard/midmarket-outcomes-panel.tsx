'use client';

import { CalendarCheck, LifeBuoy, MessageSquare, Star, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';

import type { DashboardSeriesPoint } from '@/lib/dashboard-metrics-types';
import { useDashboardI18n } from './i18n';
import { Card } from './ui';
import { useDashboardOverview } from './use-dashboard-overview';
import { LoadingState } from '@/components/ui/loading-state';

/**
 * «Результаты» Mid-Market-кабинета: что автоматизация поймала за 30 дней.
 *
 * Это не ROI в деньгах: в базе нет стоимости заявки или записи, а придумывать
 * её нельзя. Показываем измеримые исходы и качество ответов; деньги появятся
 * отдельным слоем, когда у аккаунта будет задана стоимость результата.
 */

function Metric({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card className="p-4">
      <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">
        <span aria-hidden="true">{icon}</span>
        {label}
      </span>
      <p className="mt-2 text-[26px] font-semibold leading-none tabular-nums tracking-[-1px] text-agentos-ink">
        {value}
      </p>
      {hint ? <p className="mt-1.5 text-[10.5px] leading-[1.5] text-agentos-subtle">{hint}</p> : null}
    </Card>
  );
}

function DialogChart({ series, label }: { series: readonly DashboardSeriesPoint[]; label: string }) {
  const max = Math.max(...series.map((point) => point.dialogs), 1);
  return (
    <div>
      <div
        role="img"
        aria-label={label}
        className="flex h-24 items-end gap-[3px]"
      >
        {series.map((point) => {
          const height = Math.max(2, Math.round((point.dialogs / max) * 100));
          return (
            <span
              key={point.date}
              title={`${point.date}: ${point.dialogs}`}
              className="min-w-0 flex-1 rounded-t-[2px] bg-agentos-ink/70"
              style={{ height: `${height}%` }}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-agentos-subtle">
        <span>{series[0]?.date.slice(5).replace('-', '.')}</span>
        <span>{series[series.length - 1]?.date.slice(5).replace('-', '.')}</span>
      </div>
    </div>
  );
}

export function MidMarketOutcomesPanel() {
  const { t, lang } = useDashboardI18n();
  const copy = t.midmarket.outcomes;
  const { state, reload } = useDashboardOverview();
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const data = state.status === 'ready' ? state.data : null;

  const conversion =
    data && data.dialogs > 0 ? Math.round((data.leads / data.dialogs) * 100) : null;
  const quality =
    data && data.feedback && data.feedback.total > 0
      ? copy.qualityValue(data.feedback.up, data.feedback.total)
      : copy.noQuality;

  return (
    <div className="space-y-3">
      {state.status === 'loading' ? (
        <p role="status" className="text-[12px] leading-[1.6] text-agentos-muted"><LoadingState label={copy.loading} /></p>
      ) : state.status === 'error' ? (
        <div role="alert">
          <p className="text-[12px] leading-[1.6] text-agentos-muted">{copy.error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {t.midmarket.approvals.retry}
          </button>
        </div>
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              icon={<CalendarCheck size={12} strokeWidth={1.8} />}
              label={copy.bookings}
              value={number.format(data.bookings)}
              hint={t.overview.bookingsUpcoming(data.upcomingBookings)}
            />
            <Metric
              icon={<UserPlus size={12} strokeWidth={1.8} />}
              label={copy.leads}
              value={number.format(data.leads)}
              hint={conversion === null ? copy.text : copy.conversionValue(conversion)}
            />
            <Metric
              icon={<MessageSquare size={12} strokeWidth={1.8} />}
              label={copy.dialogs}
              value={number.format(data.dialogs)}
            />
            <Metric
              icon={<LifeBuoy size={12} strokeWidth={1.8} />}
              label={copy.handoffs}
              value={number.format(data.handoffsSaved)}
              hint={t.overview.savedHandoffsHint(data.handoffsShown)}
            />
          </div>

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-medium text-agentos-ink">{t.overview.chartAria}</p>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-muted">
                <Star size={12} strokeWidth={1.7} aria-hidden="true" className="text-agentos-subtle" />
                {copy.quality}: <span className="font-medium text-agentos-ink">{quality}</span>
              </span>
            </div>
            <div className="mt-3">
              <DialogChart series={data.series} label={copy.chartAria} />
            </div>
          </Card>
        </>
      ) : null}

      <p className="text-[10.5px] leading-[1.6] text-agentos-subtle">{copy.footnote}</p>
    </div>
  );
}
