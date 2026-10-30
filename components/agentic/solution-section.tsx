import { Check } from 'lucide-react';
import { SOLUTION } from './copy';
import Reveal from './reveal';
import SectionHeading from './section-heading';
import { SplitLead } from './typography';

export default function SolutionSection() {
  return (
    <section
      id="solution"
      className="ag-section ag-section--line ag-section--violet"
      aria-labelledby="agentic-solution-title"
    >
      <div className="ag-container">
        <Reveal>
          <SectionHeading
            id="agentic-solution-title"
            index={SOLUTION.index}
            label={SOLUTION.label}
            title={SOLUTION.title}
            accent={SOLUTION.accent}
            lead={SOLUTION.lead}
          />
        </Reveal>

        <div className="ag-grid-3">
          {SOLUTION.items.map((item, index) => (
            <Reveal key={item} delay={index * 0.08} className="h-full">
              <article className="ag-card ag-card--solution">
                <div className="ag-card-top">
                  <span className="ag-tile ag-tile--green">
                    <Check size={18} strokeWidth={2.4} aria-hidden="true" />
                  </span>
                  <span className="ag-card-num">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <p className="ag-card-text">
                  <SplitLead text={item} />
                </p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
