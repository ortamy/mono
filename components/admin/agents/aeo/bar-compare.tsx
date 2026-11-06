'use client';

/**
 * Сравнение с конкурентами — горизонтальные бары.
 *
 * Намеренно не SVG: полосы должны масштабироваться вместе с текстом и
 * печататься в PDF без пересчёта координат. Тот же приём использует публичный
 * отчёт (`components/lead-gen/audit-report.tsx`), поэтому клиент видит
 * одинаковую шкалу и в бесплатном аудите, и в отчёте агента.
 *
 * Цвет — только роль, не бренд конкурента: свой сайт `agentos-ink` (чёрный в
 * светлой теме, белый в тёмной), конкуренты `agentos-muted`. `null` — сайт не
 * прочитан: полосы нет, значение «—», потому что ноль был бы оценкой.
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
  className?: string;
}

export default function AeoBarCompare({ competitors, className }: AeoBarCompareProps) {
  if (competitors.length === 0) {
    return <p className="text-small text-agentos-muted">Сравнивать не с кем: конкуренты не заданы.</p>;
  }

  return (
    <div className={cn('space-y-3.5', className)} role="img" aria-label={describe(competitors)}>
      {competitors.map((bar) => {
        const value = bar.score;
        const width = value === null ? 0 : Math.min(100, Math.max(0, value));

        return (
          <div key={`${bar.isOwn ? 'own' : 'competitor'}-${bar.url}`}>
            <div className="flex items-baseline justify-between gap-3" aria-hidden="true">
              <span
                className={cn(
                  'min-w-0 truncate text-small',
                  bar.isOwn ? 'font-medium text-agentos-ink' : 'text-agentos-muted',
                )}
              >
                {labelOf(bar)}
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
              className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft"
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
