import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import type { EducationModule } from '@/data/education';

interface ModuleCardProps {
  module: EducationModule;
}

/**
 * One module of the learning path: category, title, description, topic tags and
 * the key concept.
 *
 * The card is a plain server component — no state and no animation — because the
 * whole page is typography-driven. `scroll-mt` keeps the heading clear of the
 * fixed site header when the jump navigation lands on it, and `h-full` lets the
 * grid stretch cards to the tallest one in the row. The key-concept block is
 * pushed to the bottom with `mt-auto`, so the highlighted blocks line up across
 * a row instead of leaving a ragged edge under cards with shorter descriptions.
 */
export function ModuleCard({ module }: ModuleCardProps) {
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

        {module.link && (
          <Link
            href={module.link.href}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
          >
            {module.link.label}
            <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        )}
      </div>

      <h2 className="mt-3 text-[18px] font-semibold leading-[1.3] tracking-[-0.3px] text-agentos-ink">
        {module.title}
      </h2>
      <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{module.description}</p>

      <ul aria-label="Topics" className="mt-4 flex flex-wrap gap-1.5">
        {module.topics.map((topic) => (
          <li
            key={topic}
            className="rounded-control border border-agentos-line bg-agentos-soft px-2 py-1 text-[11.5px] leading-[1.35] text-agentos-muted"
          >
            {topic}
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-5">
        <div className="relative overflow-hidden rounded-control bg-agentos-soft px-4 py-3.5">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[2px] bg-agentos-ink" />
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
            Key concept
          </p>
          <p className="mt-1.5 text-[13px] leading-[1.6] text-agentos-ink">{module.keyConcept}</p>
        </div>
      </div>
    </article>
  );
}
