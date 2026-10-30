import { Hotel, Stethoscope, Wrench } from 'lucide-react';
import { USE_CASES } from './copy';
import Reveal from './reveal';
import SectionHeading from './section-heading';

const CASE_ICONS = {
  clinic: Stethoscope,
  hotel: Hotel,
  service: Wrench,
};

const TILE_TONES = ['ag-tile--violet', 'ag-tile--blue', 'ag-tile--violet'];

export default function UseCasesSection() {
  return (
    <section
      id="use-cases"
      className="ag-section ag-section--line"
      aria-labelledby="agentic-use-cases-title"
    >
      <div className="ag-container">
        <Reveal>
          <SectionHeading
            id="agentic-use-cases-title"
            index={USE_CASES.index}
            label={USE_CASES.label}
            title={USE_CASES.title}
            accent={USE_CASES.accent}
          />
        </Reveal>

        <div className="ag-grid-3">
          {USE_CASES.cases.map((item, index) => {
            const Icon = CASE_ICONS[item.icon];

            return (
              <Reveal key={item.title} delay={index * 0.08} className="h-full">
                <article className="ag-card ag-card--case">
                  <div className="ag-card-top">
                    <span className={`ag-tile ${TILE_TONES[index] ?? 'ag-tile--violet'}`}>
                      <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="ag-card-num">{String(index + 1).padStart(2, '0')}</span>
                  </div>

                  <h3 className="ag-case-title">{item.title}</h3>
                  <p className="ag-card-text">{item.body}</p>

                  <ul className="ag-tags" aria-label={`${item.title} capabilities`}>
                    {item.tags.map((tag) => (
                      <li key={tag} className="ag-tag">
                        {tag}
                      </li>
                    ))}
                  </ul>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
