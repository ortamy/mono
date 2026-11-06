'use client';

/**
 * Сравнение с конкурентами — горизонтальные бары.
 *
 * Намеренно не SVG: полосы должны масштабироваться вместе с текстом и
 * печататься в PDF без пересчёта координат. Тот же приём использует публичный
 * отчёт (`components/lead-gen/audit-report.tsx`), поэтому клиент видит
 * одинаковую шкалу и в бесплатном аудите, и в отчёте агента.
 *
 * Список всегда занимает одинаковую высоту: свой сайт + 3 слота. Незаполненные
 * слоты — dashed ghost-строки, а не пустота: видно потенциал сравнения и есть
 * куда нажать «добавить конкурентов».
 *
 * Цвет — только роль: свой сайт `agentos-ink`, конкуренты `agentos-muted`.
 * Лидер получает чип `upSoft/upText` — единственный цветной акцент в блоке.
 */

import type { AeoCompetitorBar } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
      .replace(/^www\./, '')
      .replace(/[/?#].*$/, '');
  }
}

function labelOf(bar: AeoCompetitorBar): string {
  const host = hostOf(bar.url) || bar.url;
  return bar.isOwn ? `Вы · ${host}` : host;
}

function describe(bars: readonly AeoCompetitorBar[]): string {
  const parts = bars.map((bar) => {
    const value = bar.score === null ? 'не прочитан' : `${bar.score} из 100`;
    return `${labelOf(bar)} — ${value}`;
  });
  return `Сравнение с конкурентами: ${parts.join('; ')}.`;
}

export interface AeoBarCompareProps {
  /** Свой сайт всегда первый (`isOwn: true`), затем конкуренты. */
  competitors: readonly AeoCompetitorBar[];
  /** Сколько всего слотов под конкурентов: незаполненные станут ghost-строками. */
  slots?: number;
  /** Подпись пустого слота. */
  missingLabel?: string;
  /** Чип у лучшего результата (показывается, только если есть с кем сравнивать). */
  leaderLabel?: string;
  className?: string;
}

export default function AeoBarCompare({
  competitors,
  slots = 3,
  missingLabel = 'Конкурент не задан',
  leaderLabel = 'лидер',
  className,
}: AeoBarCompareProps) {
  if (competitors.length === 0) {
    return <p className="text-small text-agentos-muted">Сравнивать не с кем: конкуренты не заданы.</p>;
  }

  const scored = competitors.filter((bar) => bar.score !== null);
  const leaderScore =
    scored.length > 1
      ? scored.reduce((best, bar) => Math.max(best, bar.score ?? 0), 0)
      : null;

  const ghostCount = Math.max(0, 1 + slots - competitors.length);

  return (
    <div className={cn('space-y-2.5', className)} role="img" aria-label={describe(competitors)}>
      {competitors.map((bar) => {
        const value = bar.score;
        const width = value === null ? 0 : Math.min(100, Math.max(0, value));
        const isLeader = leaderScore !== null && value === leaderScore;

        return (
          <div
            key={`${bar.isOwn ? 'own' : 'competitor'}-${bar.url}`}
            className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2"
          >
            <div className="flex items-baseline justify-between gap-3" aria-hidden="true">
              <span
                className={cn(
                  'min-w-0 truncate text-small',
                  bar.isOwn ? 'font-medium text-agentos-ink' : 'text-agentos-muted',
                )}
              >
                {labelOf(bar)}
                {isLeader ? (
                  <span className="ml-1.5 rounded-full border border-agentos-upLine bg-agentos-upSoft px-1.5 py-0.5 align-middle text-meta text-agentos-upText">
                    {leaderLabel}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 whitespace-nowrap font-mono text-small font-medium tabular-nums text-agentos-ink">
                {value === null ? (
                  <span className="text-agentos-subtle">—</span>
                ) : (
                  <>
                    {value}
                    <span className="text-agentos-subtle">/100</span>
                  </>
                )}
              </span>
            </div>

            <div
              className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-agentos-soft"
              aria-hidden="true"
            >
              <div
                className={cn(
                  'h-full rounded-full',
                  bar.isOwn ? 'bg-agentos-ink' : 'bg-agentos-muted',
                )}
                style={{ width: `${width}%` }}
              />
            </div>
          </div>
        );
      })}

      {Array.from({ length: ghostCount }, (_, index) => (
        <div
          key={`ghost-${index}`}
          aria-hidden="true"
          className="rounded-control border border-dashed border-agentos-line bg-agentos-card px-3 py-2"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-meta text-agentos-subtle">{missingLabel}</span>
            <span className="font-mono text-meta text-agentos-subtle">—</span>
          </div>
          <div className="mt-1.5 h-2 w-full rounded-full border border-dashed border-agentos-line bg-agentos-soft" />
        </div>
      ))}

      <div
        className="flex justify-between font-mono text-meta tabular-nums text-agentos-subtle"
        aria-hidden="true"
      >
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
    </div>
  );
}
