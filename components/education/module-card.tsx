import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import type { EducationModule } from '@/data/education';
import { RequestFlow } from './request-flow';

interface ModuleCardProps {
  module: EducationModule;
  /** Lesson ids already completed; shared across the whole course. */
  completedLessonIds: ReadonlySet<string>;
  onToggleLesson: (lessonId: string) => void;
}

/**
 * One module of the learning path: category, title, description, topic tags,
 * checkable lessons, the key concept, the optional flow diagram and the
 * reference links.
 *
 * The card is presentational and controlled by `LearningHub`, which owns the
 * persisted progress. `scroll-mt` keeps the heading clear of the sticky site
 * header when the jump navigation lands on it, `tabIndex={-1}` moves focus to
 * the card after such a jump, and `h-full` + `mt-auto` on the resources footer
 * line the card bottoms up across a grid row.
 */
export function ModuleCard({
  module,
  completedLessonIds,
  onToggleLesson,
}: ModuleCardProps) {
  const completedInModule = module.lessons.filter((lesson) =>
    completedLessonIds.has(lesson.id),
  ).length;

  return (
    <article
      id={module.id}
      tabIndex={-1}
      className="flex h-full scroll-mt-24 flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
            {module.category}
          </p>
          {module.critical && (
            <span className="rounded-full border border-agentos-line px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-ink">
              Critical
            </span>
          )}
        </div>
      </div>

      <h2 className="mt-3 text-[18px] font-semibold leading-[1.3] tracking-[-0.3px] text-agentos-ink">
        {module.title}
      </h2>
      <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{module.description}</p>

      <ul aria-label={`${module.title}: topics`} className="mt-4 flex flex-wrap gap-1.5">
        {module.topics.map((topic) => (
          <li
            key={topic}
            className="rounded-control border border-agentos-line bg-agentos-soft px-2 py-1 text-[11.5px] leading-[1.35] text-agentos-muted"
          >
            {topic}
          </li>
        ))}
      </ul>

      <div className="mt-5 border-t border-agentos-line pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
            Lessons
          </p>
          <p className="font-mono text-[10px] tabular-nums text-agentos-subtle">
            <span aria-hidden="true">
              {completedInModule}/{module.lessons.length}
            </span>
            <span className="sr-only">
              {completedInModule} of {module.lessons.length} lessons completed
            </span>
          </p>
        </div>
        <ul aria-label={`${module.title}: lessons`} className="mt-2 space-y-0.5">
          {module.lessons.map((lesson) => {
            const done = completedLessonIds.has(lesson.id);
            return (
              <li key={lesson.id}>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-control px-1.5 py-1.5 transition-colors hover:bg-agentos-soft">
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => onToggleLesson(lesson.id)}
                    className="mt-[3px] h-4 w-4 shrink-0 cursor-pointer accent-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  />
                  <span
                    className={
                      done
                        ? 'text-[13px] leading-snug text-agentos-subtle line-through'
                        : 'text-[13px] leading-snug text-agentos-ink'
                    }
                  >
                    {lesson.title}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="relative mt-4 overflow-hidden rounded-control bg-agentos-soft px-4 py-3.5">
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[2px] bg-agentos-ink" />
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
          Key concept
        </p>
        <p className="mt-1.5 text-[13px] leading-[1.6] text-agentos-ink">{module.keyConcept}</p>
      </div>

      {module.diagram === 'deterministic-request-flow' && <RequestFlow />}

      <div className="mt-auto pt-5">
        <div className="border-t border-agentos-line pt-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
            Resources
          </p>
          <ul aria-label={`${module.title}: resources`} className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {module.resources.map((resource) => (
              <li key={resource.href}>
                {resource.external ? (
                  <a
                    href={resource.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11.5px] leading-snug text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    <span className="text-agentos-subtle">{resource.kind}:</span>
                    <span>{resource.title}</span>
                    <ArrowUpRight size={11} strokeWidth={1.8} aria-hidden="true" />
                  </a>
                ) : (
                  <Link
                    href={resource.href}
                    className="inline-flex items-center gap-1 text-[11.5px] leading-snug text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    <span className="text-agentos-subtle">{resource.kind}:</span>
                    <span>{resource.title}</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}
