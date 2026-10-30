import { FAQ } from './copy';
import FaqAccordion from './faq-accordion';
import Reveal from './reveal';
import SectionHeading from './section-heading';

export default function FaqSection() {
  return (
    <section id="faq" className="ag-section ag-section--line" aria-labelledby="agentic-faq-title">
      <div className="ag-container">
        <div className="ag-faq-layout">
          <Reveal>
            <SectionHeading id="agentic-faq-title" index={FAQ.index} label={FAQ.label} title={FAQ.title} />
          </Reveal>

          <Reveal delay={0.12}>
            <FaqAccordion />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
