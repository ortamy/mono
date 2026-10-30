import { Check } from 'lucide-react';
import { SOLUTION } from './copy';
import SectionHeading from './section-heading';
import { SplitLead } from './typography';

export default function SolutionSection() {
  return (
    <section
      id="solution"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-solution-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-solution-title"
          label={SOLUTION.label}
          title={SOLUTION.title}
          lead={SOLUTION.lead}
        />

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {SOLUTION.items.map((item) => (
            <article
              key={item}
              className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-colors hover:border-agentos-ink sm:p-7"
            >
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                aria-hidden="true"
              >
                <Check size={18} strokeWidth={1.8} />
              </span>
              <p className="mt-5 text-[14px] leading-[1.65] text-agentos-muted">
                <SplitLead text={item} />
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
