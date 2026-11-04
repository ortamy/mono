'use client';

import { Bug, Rocket } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { FEATURE_LOG, type ChangelogKind } from '@/data/changelog';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Журнал фич»: таймлайн релизов продукта.
 *
 * Данные — статический массив data/changelog.ts, тексты — featureLog в
 * lib/admin-i18n.ts. Панель ничего не запрашивает и не держит состояния:
 * поэтому у неё нет loading/error и она не ходит в /api/admin/*.
 *
 * Рельса повторяет «Стратегию» (roadmap.tsx): grid 18px + карточка, линия
 * обрывается на первой и последней записи, точка — ink у самой свежей и faint
 * у остальных. Цветом выделена только свежесть; категория — нейтральный чип:
 * up/down зарезервированы за статусом (docs/ui/RULES.md §2).
 *
 * Иконка — смысл, а не декор: Rocket у feature, Bug у fix. Подпись вида уходит
 * в sr-only, чтобы скринридер не терял разницу между возможностью и фиксом.
 */

const KIND_ICON: Record<ChangelogKind, LucideIcon> = {
  feature: Rocket,
  fix: Bug,
};

/**
 * Дата из ISO `YYYY-MM-DD` без времени.
 *
 * `new Date('2026-11-04')` — это UTC-полночь, и в часовом поясе западнее UTC
 * день уезжает на предыдущий (та же ловушка, что в content-calendar-panel).
 * Собираем дату из частей в локальном поясе: рендер детерминирован и не
 * расходится с сервером при гидратации.
 */
function parseReleaseDay(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function releaseDate(iso: string, lang: Language): string {
  const date = parseReleaseDay(iso);
  if (!date) return iso;
  return new Intl.DateTimeFormat(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function FeatureLogPanel() {
  const { lang, t } = useAdminI18n();
  const copy = t.featureLog;

  return (
    <section aria-labelledby="admin-heading-feature-log">
      <div className="mb-6 max-w-[640px]">
        <h2
          id="admin-heading-feature-log"
          className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
        >
          {copy.heading}
        </h2>
        <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">{copy.subtitle}</p>
      </div>

      {FEATURE_LOG.length === 0 ? (
        <p className="max-w-[640px] rounded-agentos border border-agentos-line bg-agentos-card px-4 py-6 text-[12.5px] leading-[1.6] text-agentos-muted">
          {copy.empty}
        </p>
      ) : (
        <ol className="max-w-[760px]">
          {FEATURE_LOG.map((entry, index) => {
            const Icon = KIND_ICON[entry.kind];
            const isFirst = index === 0;
            const isLast = index === FEATURE_LOG.length - 1;
            const entryCopy = copy.entries[entry.id];

            return (
              <li
                key={entry.id}
                className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-4 sm:gap-x-5"
              >
                {/* Рельса: линия и точка. Линия обрывается на первой и последней записи. */}
                <div className="relative flex justify-center" aria-hidden="true">
                  <span
                    className={cn(
                      'absolute left-1/2 w-px -translate-x-1/2 bg-agentos-line',
                      isFirst
                        ? 'top-[17px] bottom-0'
                        : isLast
                          ? 'top-0 h-[9px]'
                          : 'top-0 bottom-0',
                    )}
                  />
                  <span
                    className={cn(
                      'relative z-10 mt-[9px] h-2 w-2 shrink-0 rounded-full ring-4 ring-agentos-bg',
                      isFirst ? 'bg-agentos-ink' : 'bg-agentos-faint',
                    )}
                  />
                </div>

                <article
                  className={cn(
                    'rounded-agentos border border-agentos-line bg-agentos-card p-4 transition-colors duration-200 hover:border-agentos-faint sm:p-5',
                    !isLast && 'mb-4',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-soft text-agentos-ink"
                      aria-hidden="true"
                    >
                      <Icon size={16} strokeWidth={1.8} />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <time
                          dateTime={entry.date}
                          className="text-[10.5px] font-medium tabular-nums text-agentos-subtle"
                        >
                          {releaseDate(entry.date, lang)}
                        </time>
                        <span className="rounded-full border border-agentos-line bg-agentos-soft px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-agentos-muted">
                          v{entry.version}
                        </span>
                        <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10.5px] font-medium text-agentos-muted">
                          {copy.categories[entry.category]}
                        </span>
                      </div>

                      <h3 className="mt-2 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                        <span className="sr-only">{copy.kinds[entry.kind]}: </span>
                        {entryCopy.title}
                      </h3>
                      <p className="mt-1.5 max-w-[620px] text-[13px] leading-[1.65] text-agentos-muted">
                        {entryCopy.description}
                      </p>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
