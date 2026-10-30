'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { Check } from 'lucide-react';

import { EDUCATION_META, EDUCATION_MODULES } from '@/data/education';
import {
  getProgressServerSnapshot,
  getProgressSnapshot,
  parseCompletedLessons,
  subscribeToProgress,
  toggleStoredLesson,
} from '@/lib/education-progress';
import { EducationNav } from './education-nav';
import { ModuleCard } from './module-card';

const TOTAL_LESSONS = EDUCATION_MODULES.reduce(
  (total, module) => total + module.lessons.length,
  0,
);

/**
 * Interactive part of /education: the overall progress bar, the jump
 * navigation and the lesson cards.
 *
 * Progress is client-only and read through `useSyncExternalStore`, so the first
 * render (server and hydration) always says "0 of N" and the saved value is
 * applied in a single follow-up pass — no hydration mismatch and no
 * `setState` inside an effect. `lib/education-progress.ts` owns localStorage,
 * validation and the same-tab/cross-tab subscriptions.
 */
export function LearningHub() {
  const rawProgress = useSyncExternalStore(
    subscribeToProgress,
    getProgressSnapshot,
    getProgressServerSnapshot,
  );

  const completedLessons = useMemo(() => parseCompletedLessons(rawProgress), [rawProgress]);
  const completedSet = useMemo(() => new Set(completedLessons), [completedLessons]);
  const completedCount = completedLessons.length;
  const progress =
    TOTAL_LESSONS === 0
      ? 0
      : Math.min(100, Math.round((completedCount / TOTAL_LESSONS) * 100));
  const allDone = TOTAL_LESSONS > 0 && completedCount === TOTAL_LESSONS;

  const toggleLesson = useCallback((lessonId: string) => {
    toggleStoredLesson(lessonId);
  }, []);

  return (
    <>
      <section className="mx-auto max-w-[1080px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-agentos-subtle">
          {EDUCATION_META.eyebrow}
        </p>
        <h1 className="mt-4 max-w-[760px] text-balance text-[clamp(32px,4.6vw,48px)] font-semibold leading-[1.08] tracking-[-1.6px] text-agentos-ink sm:tracking-[-1.8px]">
          {EDUCATION_META.title}
        </h1>
        <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
          {EDUCATION_META.subtitle}
        </p>

        <div className="mt-8 max-w-[640px]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-agentos-subtle">
              Overall progress
            </p>
            <p className="font-mono text-[11px] tabular-nums text-agentos-subtle">
              {completedCount} of {TOTAL_LESSONS} lessons completed
            </p>
          </div>
          <div
            role="progressbar"
            aria-label="Course progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-valuetext={`${completedCount} of ${TOTAL_LESSONS} lessons completed`}
            className="mt-2.5 h-2 overflow-hidden rounded-full bg-agentos-line"
          >
            <div
              className="h-full rounded-full bg-agentos-ink transition-[width] duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-4 font-mono text-[11px] text-agentos-subtle">
            <span className="tabular-nums">{progress}%</span>
            {allDone && (
              <span className="inline-flex items-center gap-1.5 text-agentos-ink">
                <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                Path complete
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1080px] px-5 pb-20 sm:px-8 sm:pb-24">
        {/* No `lg:items-start`: the aside must stretch to the card row so the
            sticky contents column has room to stick while the cards scroll. */}
        <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12">
          <EducationNav modules={EDUCATION_MODULES} />

          <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
            {EDUCATION_MODULES.map((module) => (
              <ModuleCard
                key={module.id}
                module={module}
                completedLessonIds={completedSet}
                onToggleLesson={toggleLesson}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
