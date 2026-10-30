import { X } from 'lucide-react';
import { PROBLEM } from './copy';
import Reveal from './reveal';
import SectionHeading from './section-heading';
import { SplitLead } from './typography';

export default function ProblemSection() {
  return (
    <section id="problem" className="ag-section ag-section--line" aria-labelledby="agentic-problem-title">
      <div className="ag-container">
        <Reveal>
          <SectionHeading
            id="agentic-problem-title"
            index={PROBLEM.index}
            label={PROBLEM.label}
            title={PROBLEM.title}
            lead={PROBLEM.lead}
          />
        </Reveal>

        <div className="ag-grid-3">
          {PROBLEM.items.map((item, index) => (
            <Reveal key={item} delay={index * 0.08} className="h-full">
              <article className="ag-card ag-card--problem">
                <div className="ag-card-top">
                  <span className="ag-tile ag-tile--red">
                    <X size={18} strokeWidth={2.2} aria-hidden="true" />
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
