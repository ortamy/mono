import BentoCards from './bento-cards';
import { SOLUTION } from './copy';
import SectionHeading from './section-heading';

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
        <BentoCards tone="solution" items={SOLUTION.items} />
      </div>
    </section>
  );
}
