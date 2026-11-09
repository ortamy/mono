'use client';

import { ArrowRight, CheckCircle2, CircleAlert, Gauge } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import type { CroAlert, CroTab } from '@/lib/cro/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * CRO banner on the Admin Overview.
 *
 * A red banner is deliberately the first thing under the page header: the
 * operator should see the one action that unblocks revenue before the client
 * table. Yellow and green stay compact; red gets the full treatment with the
 * evidence for each blocker.
 *
 * The text comes from the CRO (rules or the latest agent run). Labels are
 * localized here; the action itself is written by the CRO in Russian, matching
 * the other rule-based recommendations in the admin.
 */

const TONE = {
  red: {
    section: 'border-agentos-down/40 bg-agentos-down/5',
    icon: 'bg-agentos-down text-white',
    label: 'text-agentos-down',
    button: 'border-agentos-down bg-agentos-down text-white hover:bg-agentos-down/90',
  },
  yellow: {
    section: 'border-agentos-line bg-agentos-soft/70',
    icon: 'bg-agentos-ink text-white',
    label: 'text-agentos-graphite',
    button: 'border-agentos-ink bg-agentos-ink text-white hover:bg-agentos-graphite',
  },
  green: {
    section: 'border-agentos-up/30 bg-agentos-up/5',
    icon: 'bg-agentos-upText text-white',
    label: 'text-agentos-upText',
    button: 'border-agentos-line bg-agentos-card text-agentos-ink hover:border-agentos-ink/30',
  },
} as const;

function runLabel(iso: string): string {
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return iso.slice(0, 16);
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function money(value: number): string {
  return `$${Math.round(value)}`;
}

export function CroBanner({
  cro,
  loading,
  error,
  onNavigate,
  onOpenNotifications,
}: {
  cro: CroAlert | null;
  loading: boolean;
  error: string;
  onNavigate: (tab: CroTab) => void;
  /** Ссылка в ленту: баннер отвечает «что сейчас», лента — «что было». */
  onOpenNotifications?: () => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.overview.cro;

  if (!cro) {
    if (error) {
      return (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-soft/70 px-4 py-2.5 text-[11.5px] text-agentos-muted"
        >
          <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
          {copy.error}
        </div>
      );
    }
    return (
      <div
        role="status"
        aria-busy={loading}
        className="mt-4 flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[11.5px] text-agentos-subtle"
      >
        {loading ? (
          <ThinkingOrb state="working" size={20} label="Загрузка" />
        ) : (
          <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
        )}
        {loading ? copy.loading : copy.error}
      </div>
    );
  }

  const tone = TONE[cro.status];
  const Icon = cro.status === 'green' ? CheckCircle2 : cro.status === 'yellow' ? Gauge : CircleAlert;

  return (
    <section
      aria-labelledby="admin-cro-heading"
      className={cn('mt-4 overflow-hidden rounded-agentos border', tone.section)}
    >
      <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-control',
              tone.icon,
            )}
            aria-hidden="true"
          >
            <Icon size={17} strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p className={cn('text-[10px] font-semibold uppercase tracking-[0.14em]', tone.label)}>
              {copy.title} · {copy.status[cro.status]}
            </p>
            <h2
              id="admin-cro-heading"
              className="mt-1 max-w-[72ch] text-[18px] font-semibold leading-[1.3] tracking-[-0.35px] text-agentos-ink"
            >
              {cro.primaryAction}
            </h2>
            <p className="mt-1.5 max-w-[80ch] text-[12px] leading-[1.55] text-agentos-muted">
              {cro.summary}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(cro.actionTab)}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 self-start rounded-agentos border px-3.5 py-2 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
            tone.button,
          )}
        >
          {copy.open}
          <ArrowRight size={12} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>

      {cro.blockers.length > 0 && (
        <ol className="grid gap-2 border-t border-agentos-line/70 px-5 py-3.5 sm:grid-cols-3">
          {cro.blockers.map((blocker, index) => (
            <li key={blocker.id} className="min-w-0">
              <p className="text-[11px] font-semibold leading-[1.4] text-agentos-ink">
                {index + 1}. {blocker.title}
              </p>
              {blocker.evidence && (
                <p className="mt-1 text-[10.5px] leading-[1.5] text-agentos-subtle">
                  {blocker.evidence}
                </p>
              )}
              {blocker.moneyAtRiskUsd !== null && blocker.moneyAtRiskUsd > 0 && (
                <p className={cn('mt-1 text-[10.5px] font-medium', tone.label)}>
                  {copy.moneyAtRisk(money(blocker.moneyAtRiskUsd))}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line/70 px-5 py-2.5 text-[10.5px] text-agentos-faint">
        <span>
          {cro.source === 'agent' && cro.runAt
            ? copy.sourceAgent(runLabel(cro.runAt))
            : copy.sourceRules}
        </span>
        {onOpenNotifications && (
          <button
            type="button"
            onClick={onOpenNotifications}
            className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {t.notifications.openFeed}
            <ArrowRight size={11} strokeWidth={1.9} aria-hidden="true" />
          </button>
        )}
        {cro.dataGaps.length > 0 && (
          <span className="min-w-0 truncate" title={cro.dataGaps.join(' ')}>
            {copy.dataGaps}: {cro.dataGaps[0]}
          </span>
        )}
      </div>
    </section>
  );
}
