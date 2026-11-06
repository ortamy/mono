'use client';

import Link from 'next/link';

import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Стратегия»: пять фаз эволюции mono.
 *
 * Страница читается как документ, а не как пульт: ни запросов, ни кнопок, ни
 * таблиц. Порядок фаз задаёт массив PHASES, текст — lib/admin-i18n.ts, поэтому
 * переключение RU/EN меняет страницу на месте и не разрывает её с сайдбаром.
 *
 * Палитра подчёркнуто монохромная: цветом выделена только точка статуса
 * (up — активная фаза, warn — в работе, faint — icebox), остальное — ink,
 * muted и line. Так страница остаётся стратегией, а не дашбордом.
 *
 * Четвёртая фаза — vision-документ `docs/01-product/AUTONOMOUS_VISION.md`,
 * пятая (Agent Marketplace) — раздел «Фаза 5» в `docs/01-product/ROADMAP.md`. Обе
 * ведут на `/admin/docs#<slug>`: у документации один маршрут, конкретный
 * документ открывается hash'ем (см. `components/docs/DocsReader`).
 *
 * Число фаз нигде не захардкожено: рельса, отступы и обрыв линии считаются от
 * длины `PHASES`, поэтому шестая фаза добавляется одной строкой в массив и
 * текстом в `lib/admin-i18n.ts`.
 */

type RoadmapPhaseId = 'solo' | 'smb' | 'enterprise' | 'evolving' | 'marketplace';

type RoadmapPhase = {
  id: RoadmapPhaseId;
  /** Заливка точки статуса. */
  dot: string;
  /** Цвет текста статуса в бейдже. */
  statusText: string;
  /** Ссылка на документ-основание, если фаза им описана. */
  docHref?: string;
};

/** Фазы по порядку и цвет их статуса: заливка точки и текст бейджа. */
const PHASES: RoadmapPhase[] = [
  { id: 'solo', dot: 'bg-agentos-up', statusText: 'text-agentos-upText' },
  { id: 'smb', dot: 'bg-agentos-warn', statusText: 'text-agentos-warn' },
  { id: 'enterprise', dot: 'bg-agentos-faint', statusText: 'text-agentos-subtle' },
  {
    id: 'evolving',
    dot: 'bg-agentos-faint',
    statusText: 'text-agentos-subtle',
    docHref: '/admin/docs#01-product/AUTONOMOUS_VISION',
  },
  {
    id: 'marketplace',
    dot: 'bg-agentos-faint',
    statusText: 'text-agentos-subtle',
    docHref: '/admin/docs#01-product/ROADMAP',
  },
];

export default function RoadmapPanel() {
  const { t } = useAdminI18n();

  return (
    <section aria-labelledby="admin-heading-roadmap">
      <div className="mb-6 max-w-[640px]">
        <h2
          id="admin-heading-roadmap"
          className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
        >
          {t.roadmap.heading}
        </h2>
        <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">{t.roadmap.subtitle}</p>
      </div>

      <ol className="max-w-[760px]">
        {PHASES.map((phase, index) => {
          const copy = t.roadmap.phases[phase.id];
          const isLast = index === PHASES.length - 1;

          return (
            <li
              key={phase.id}
              className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-4 sm:gap-x-5"
            >
              {/* Рельса: линия и точка статуса. Линия обрывается на первой и последней фазе. */}
              <div className="relative flex justify-center" aria-hidden="true">
                <span
                  className={cn(
                    'absolute left-1/2 w-px -translate-x-1/2 bg-agentos-line',
                    index === 0
                      ? 'top-[17px] bottom-0'
                      : isLast
                        ? 'top-0 h-[9px]'
                        : 'top-0 bottom-0',
                  )}
                />
                <span
                  className={cn(
                    'relative z-10 mt-[9px] h-2 w-2 shrink-0 rounded-full ring-4 ring-agentos-bg',
                    phase.dot,
                  )}
                />
              </div>

              <article
                className={cn(
                  'rounded-agentos border border-agentos-line bg-agentos-card p-4 transition-colors duration-200 hover:border-agentos-faint sm:p-5',
                  !isLast && 'mb-4',
                )}
              >
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                    {t.roadmap.phaseLabel(index + 1)}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-soft px-2 py-0.5 text-[10.5px] font-medium',
                      phase.statusText,
                    )}
                  >
                    <span className={cn('h-1 w-1 rounded-full', phase.dot)} aria-hidden="true" />
                    {copy.status}
                  </span>
                  {copy.badge && (
                    <span className="inline-flex items-center rounded-full border border-dashed border-agentos-line px-2 py-0.5 text-[10.5px] font-medium text-agentos-subtle">
                      {copy.badge}
                    </span>
                  )}
                </div>

                <h3 className="mt-2.5 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                  {copy.title}
                </h3>
                <p className="mt-1.5 text-[13px] leading-[1.65] text-agentos-muted">{copy.body}</p>

                {phase.docHref && (
                  <Link
                    href={phase.docHref}
                    className="mt-2.5 inline-flex items-center gap-1 rounded-[3px] text-[12px] font-medium text-agentos-ink underline underline-offset-2 transition-colors hover:text-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {t.roadmap.learnMore}
                    <span aria-hidden="true">→</span>
                  </Link>
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
