import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

export default function MarketStatsSection({ lang }: { lang: AgenticLang }) {
  const { market } = agenticCopy(lang);

  return (
    <section
      id="market"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-market-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="agentic-market-title" label={market.label} title={market.title} />

        {/*
          Three columns start at xl, not sm: the dominant 60px numerals need
          ~288px of card content ("€194 млн" is the widest), and a 3-up grid at
          tablet width wraps the value onto two lines. Below xl the cards stack
          full-width, which keeps the numbers on one line and still dominant.
        */}
        <dl className="mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line xl:grid-cols-3">
          {market.stats.map((stat) => (
            <div key={stat.company} className="bg-agentos-card px-5 py-7 sm:px-7">
              <dt className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-muted">
                {stat.company}
              </dt>
              <dd className="mt-3 text-5xl font-bold leading-none tracking-tight tabular-nums text-agentos-ink md:text-6xl">
                {stat.value}
              </dd>
              <p className="mt-2 text-[13px] leading-snug text-agentos-muted">{stat.desc}</p>
            </div>
          ))}
        </dl>

        <p className="mt-4 max-w-[620px] text-[12px] leading-[1.6] text-agentos-subtle">
          {market.disclaimer}
        </p>
        <p className="mt-2 max-w-[620px] text-[14px] leading-[1.65] text-agentos-muted">
          {market.note}
        </p>
      </div>
    </section>
  );
}
