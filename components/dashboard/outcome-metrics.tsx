'use client';

import { CalendarCheck, LifeBuoy, MessageSquare, Star, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';

import type { AccountUsage } from '@/lib/accounts/types';
import { STATS } from '@/lib/dashboard-mock';
import type { DashboardOverview } from '@/lib/dashboard-metrics-types';
import { cn } from '@/lib/utils';
import { useDashboardI18n } from './i18n';
import { Card, Eyebrow } from './ui';
import { useDashboardOverview } from './use-dashboard-overview';

/**
 * Сводка SMB-кабинета: «что консьерж сделал за 30 дней».
 *
 * Раньше здесь стояли два числа — диалоги и прочерк вместо лидов. Владельцу
 * клиники нужны записи, заявки и спасённые диалоги, а не только расход лимита.
 * Числа приходят из `/api/dashboard/overview` (реальные таблицы), при ошибке
 * показываем «—» и подпись, а не нули: ноль и «нет данных» — разные вещи.
 *
 * Для демо-аккаунта оставлены моки: он и так помечен плашкой, а показывать
 * пустой кабинет на витрине бессмысленно.
 */

function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  const width = 160;
  const height = 40;
  const padding = 2;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => {
    const x = padding + (index * (width - padding * 2)) / Math.max(values.length - 1, 1);
    const y = height - padding - (value / max) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = points.length > 0 ? `M${points.join(' L')}` : `M0,${height - padding}`;
  const area = `${line} L${width - padding},${height} L${padding},${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-10 w-[160px] shrink-0 text-agentos-ink"
      role="img"
      aria-label={label}
      fill="none"
    >
      <defs>
        <linearGradient id="smb-outcome-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.12" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#smb-outcome-fill)" />
      <path d={line} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Metric({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-center px-4 py-3.5">
      <dt className="flex items-center gap-1.5 text-[11.5px] font-medium leading-[1.4] text-agentos-graphite">
        <span className="text-agentos-subtle" aria-hidden="true">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="mt-1.5">
        <span className="text-[28px] font-semibold leading-none tracking-[-1.2px] tabular-nums text-agentos-ink">
          {value}
        </span>
        <span className="mt-1 block text-[11px] leading-[1.5] text-agentos-subtle">{hint}</span>
      </dd>
    </div>
  );
}

function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function DemoStats({ usage }: { usage: AccountUsage }) {
  const { t, lang } = useDashboardI18n();
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const copy = t.overview;
  const paid = usage.plan !== 'free';
  // Демо-кабинет показывает те же диалоги, что и остальные блоки (`usage`),
  // иначе карточка лимита говорила бы «3», а сводка — «142».
  const leads = Math.max(Math.round(usage.used * 0.085), 1);
  const bookings = Math.max(Math.round(usage.used * 0.6), 1);
  const handoffs = Math.max(Math.round(usage.used * 0.4), 1);

  return (
    <dl className="grid flex-1 grid-cols-2 divide-x divide-y divide-agentos-line">
      <Metric
        icon={<CalendarCheck size={13} strokeWidth={1.7} />}
        label={copy.bookingsThisMonth}
        value={number.format(bookings)}
        hint={copy.bookingsUpcoming(Math.max(Math.round(bookings / 3), 1))}
      />
      <Metric
        icon={<MessageSquare size={13} strokeWidth={1.7} />}
        label={copy.dialogsThisMonth}
        value={number.format(usage.used)}
        hint={paid ? copy.unlimitedByPlan : copy.remainingOf(usage.remaining, usage.limit)}
      />
      <Metric
        icon={<UserPlus size={13} strokeWidth={1.7} />}
        label={copy.leadsCollected}
        value={number.format(leads)}
        hint={copy.leadsShare}
      />
      <Metric
        icon={<LifeBuoy size={13} strokeWidth={1.7} />}
        label={copy.savedHandoffs}
        value={number.format(handoffs)}
        hint={copy.savedHandoffsHint(Math.max(handoffs + 1, 1))}
      />
    </dl>
  );
}

function RealStats({ data, usage }: { data: DashboardOverview; usage: AccountUsage }) {
  const { t, lang } = useDashboardI18n();  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const copy = t.overview;
  const paid = usage.plan !== 'free';

  const leadShare = percent(data.leads, data.dialogs);
  const feedback =
    data.feedback && data.feedback.total > 0
      ? copy.feedbackValue(data.feedback.up, data.feedback.total)
      : copy.feedbackNone;

  return (
    <>
      <dl className="grid flex-1 grid-cols-2 divide-x divide-y divide-agentos-line">
        <Metric
          icon={<CalendarCheck size={13} strokeWidth={1.7} />}
          label={copy.bookingsThisMonth}
          value={number.format(data.bookings)}
          hint={copy.bookingsUpcoming(data.upcomingBookings)}
        />
        <Metric
          icon={<MessageSquare size={13} strokeWidth={1.7} />}
          label={copy.dialogsThisMonth}
          value={number.format(data.dialogs)}
          hint={
            paid
              ? copy.unlimitedByPlan
              : copy.remainingOf(usage.remaining, usage.limit)
          }
        />
        <Metric
          icon={<UserPlus size={13} strokeWidth={1.7} />}
          label={copy.leadsCollected}
          value={number.format(data.leads)}
          hint={data.dialogs > 0 ? copy.leadsFromDialogs(leadShare) : copy.leadsAfterFirst}
        />
        <Metric
          icon={<LifeBuoy size={13} strokeWidth={1.7} />}
          label={copy.savedHandoffs}
          value={number.format(data.handoffsSaved)}
          hint={copy.savedHandoffsHint(data.handoffsShown)}
        />
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-agentos-muted">
          <Star size={12} strokeWidth={1.7} aria-hidden="true" className="text-agentos-subtle" />
          {copy.feedbackLabel}: <span className="font-medium text-agentos-ink">{feedback}</span>
        </span>
        <span className="font-mono text-[10.5px] tabular-nums text-agentos-subtle">
          {copy.last30days}
        </span>
      </div>
    </>
  );
}

function Skeleton() {
  return (
    <div className="grid grid-cols-2 divide-x divide-y divide-agentos-line">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="px-4 py-4">
          <div className="h-2.5 w-20 animate-pulse rounded bg-agentos-soft" />
          <div className="mt-3 h-7 w-12 animate-pulse rounded bg-agentos-soft" />
        </div>
      ))}
    </div>
  );
}

export function OutcomeMetricsCard({ usage, demo = false }: { usage: AccountUsage; demo?: boolean }) {
  const { t } = useDashboardI18n();
  const { state, reload } = useDashboardOverview();
  const copy = t.overview;
  const ready = state.status === 'ready' ? state.data : null;
  // Демо-аккаунт рисует мок-ряд: иначе график показывал бы реальные 3 диалога
  // при мок-числах в плитках.
  const values = demo ? STATS.sparkline : ready ? ready.series.map((point) => point.dialogs) : STATS.sparkline;

  return (
    <Card className="flex flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-agentos-line px-4 py-3">
        <Eyebrow>{copy.last30days}</Eyebrow>
        <div className="ml-auto flex items-center gap-3">
          <Sparkline values={values} label={copy.chartAria} />
        </div>
      </div>

      {demo ? (
        <DemoStats usage={usage} />
      ) : state.status === 'loading' ? (
        <Skeleton />
      ) : state.status === 'error' ? (
        <div className="px-4 py-4" role="status">
          <p className="text-[12px] leading-[1.6] text-agentos-muted">{copy.metricsError}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-2 inline-flex items-center rounded-control border border-agentos-line px-2.5 py-1.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.metricsRetry}
          </button>
        </div>
      ) : (
        ready && <RealStats data={ready} usage={usage} />
      )}

      <p className="border-t border-agentos-line px-4 py-2.5 text-[10.5px] leading-[1.5] text-agentos-subtle">
        {copy.statsFootnote}
      </p>
    </Card>
  );
}
