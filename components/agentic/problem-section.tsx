import BentoCards from './bento-cards';
import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

export default function ProblemSection({ lang }: { lang: AgenticLang }) {
  const { problem } = agenticCopy(lang);

  return (
    <section
      id="problem"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-problem-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-problem-title"
          label={problem.label}
          title={problem.title}
          lead={problem.lead}
        />
        <BentoCards tone="problem" items={problem.items} />
      </div>
    </section>
  );
}
