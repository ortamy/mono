import { MARKET } from './copy';
import Reveal from './reveal';
import SectionHeading from './section-heading';
import { Accent } from './typography';

export default function MarketStatsSection() {
  return (
    <section
      id="market"
      className="ag-section ag-section--line ag-section--green"
      aria-labelledby="agentic-market-title"
    >
      <div className="ag-container">
        <Reveal>
          <SectionHeading
            id="agentic-market-title"
            index={MARKET.index}
            label={MARKET.label}
            title={MARKET.title}
            accent={MARKET.accent}
          />
        </Reveal>

        <div className="ag-grid-stats">
          {MARKET.stats.map((stat, index) => (
            <Reveal key={stat.company} delay={index * 0.08} className="h-full">
              <article className="ag-stat-card">
                <p className="ag-stat-co">{stat.company}</p>
                <strong className="ag-stat-value">{stat.value}</strong>
                <p className="ag-stat-desc">{stat.desc}</p>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.16}>
          <p className="ag-stats-note">
            <Accent text={MARKET.note} accent={MARKET.noteAccent} />
          </p>
        </Reveal>
      </div>
    </section>
  );
}
