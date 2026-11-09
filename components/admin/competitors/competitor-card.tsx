'use client';

/**
 * Карточка конкурента в сетке вкладки.
 *
 * Два действия, как у AEO-Агента: «Открыть» ведёт на каноническую страницу
 * отчёта (её можно переслать и открыть в новой вкладке), «Запустить» создаёт
 * новый прогон. Во время прогона вторая кнопка выключена и показывает прогресс.
 */

import Link from 'next/link';
import { Globe, Play, RefreshCw } from 'lucide-react';

import type { CompetitorCard } from '@/lib/competitors/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import { ThinkingOrb } from '../ThinkingOrb';
import { CompetitorStatusPill, competitorStatusOf } from './status-pill';
import {
  PRIMARY_CTA,
  SECONDARY_CTA,
  formatCompetitorDate,
  formatCompetitorDateTime,
} from './ui';

export interface CompetitorCardProps {
  card: CompetitorCard;
  /** Идёт запрос на запуск именно этого конкурента. */
  launching: boolean;
  onRun: (competitorId: string) => void;
}

function percent(done: number, total: number): number {
  return Math.round((Math.min(done, total) / Math.max(total, 1)) * 100);
}

export default function CompetitorCard({ card, launching, onRun }: CompetitorCardProps) {
  const { lang, t } = useAdminI18n();
  const copy = t.competitors;
  const { competitor, latest } = card;
  const status = competitorStatusOf(competitor.status, latest);
  const busy = status === 'running';
  const failed = status === 'failed';
  const archived = status === 'archived' || status === 'paused';
  const name = competitor.name || competitor.origin;

  const analyzedAt = latest ? formatCompetitorDateTime(latest.completedAt, lang) : '';
  const dateLabel = analyzedAt || (latest ? formatCompetitorDate(latest.createdAt, lang) : '');

  return (
    <article
      className={cn(
        'flex flex-col rounded-[8px] border border-agentos-line bg-agentos-card p-4',
        archived && 'opacity-75',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted"
            aria-hidden="true"
          >
            <Globe size={16} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-small font-medium text-agentos-ink">{name}</p>
            <p className="truncate text-meta text-agentos-subtle">{competitor.origin}</p>
          </div>
        </div>

        <CompetitorStatusPill lifecycle={competitor.status} latest={latest} />
      </div>

      <p className="mt-3 line-clamp-2 text-meta text-agentos-muted">
        {[competitor.segment, ...competitor.tags].filter(Boolean).join(' · ') ||
          competitor.notes ||
          copy.neverRun}
      </p>

      {busy && latest ? (
        <div className="mt-3" aria-hidden="true">
          <div className="h-1.5 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft">
            <div
              className="h-full rounded-full bg-agentos-ink transition-[width] duration-300"
              style={{ width: `${percent(latest.progress.done, latest.progress.total)}%` }}
            />
          </div>
        </div>
      ) : null}

      {status === 'done' && latest ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-agentos-line py-2.5">
          <div>
            <dt className="text-meta text-agentos-subtle">{copy.score}</dt>
            <dd className="mt-0.5 font-mono text-small font-medium tabular-nums text-agentos-ink">
              {latest.score ?? '—'}
              <span className="text-meta text-agentos-subtle">/100</span>
            </dd>
          </div>
          <div>
            <dt className="text-meta text-agentos-subtle">{copy.ideas}</dt>
            <dd className="mt-0.5 font-mono text-small font-medium tabular-nums text-agentos-ink">
              {latest.takeawaysCount}
            </dd>
          </div>
        </dl>
      ) : null}

      {dateLabel ? (
        <p className="mt-2 text-meta text-agentos-subtle">
          {copy.lastRun}: {dateLabel}
        </p>
      ) : null}

      {failed && latest?.errorCode ? (
        <p className="mt-2 break-all font-mono text-meta text-agentos-subtle">
          {latest.errorCode}
          {latest.errorMessage ? ` · ${latest.errorMessage}` : ''}
        </p>
      ) : null}

      <div className="mt-auto flex items-center gap-2 pt-3">
        <Link href={`/admin/competitors/${competitor.id}`} className={PRIMARY_CTA}>
          {copy.open}
        </Link>
        {busy ? (
          <button type="button" disabled className={SECONDARY_CTA}>
            <ThinkingOrb state="searching" size={20} label={copy.running} decorative />
            {copy.running}
          </button>
        ) : failed ? (
          <button
            type="button"
            onClick={() => onRun(competitor.id)}
            disabled={launching}
            className={SECONDARY_CTA}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {copy.runAgain}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onRun(competitor.id)}
            disabled={launching}
            className={SECONDARY_CTA}
          >
            <Play size={16} aria-hidden="true" />
            {latest ? copy.runAgain : copy.run}
          </button>
        )}
      </div>
    </article>
  );
}
