import BentoCards from './bento-cards';
import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

export default function SolutionSection({ lang }: { lang: AgenticLang }) {
  const { solution } = agenticCopy(lang);

  return (
    <section
      id="solution"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-solution-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-solution-title"
          label={solution.label}
          title={solution.title}
          lead={solution.lead}
        />
        <BentoCards tone="solution" items={solution.items} />
      </div>
    </section>
  );
}
