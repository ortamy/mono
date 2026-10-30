import BentoCards from './bento-cards';
import { PROBLEM } from './copy';
import SectionHeading from './section-heading';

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
        <BentoCards tone="problem" items={PROBLEM.items} />
      </div>
    </section>
  );
}
