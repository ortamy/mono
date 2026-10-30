import { X } from 'lucide-react';
import { PROBLEM } from './copy';
import SectionHeading from './section-heading';
import { SplitLead } from './typography';

export default function ProblemSection() {
  return (
    <section
      id="problem"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-problem-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-problem-title"
          label={PROBLEM.label}
          title={PROBLEM.title}
          lead={PROBLEM.lead}
        />

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {PROBLEM.items.map((item) => (
            <article
              key={item}
              className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-colors hover:border-agentos-ink sm:p-7"
            >
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                aria-hidden="true"
              >
                <X size={18} strokeWidth={1.6} />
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
