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

        <dl className="mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line sm:grid-cols-3">
          {market.stats.map((stat) => (
            <div key={stat.company} className="bg-agentos-card px-5 py-7 sm:px-7">
              <dt className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-muted">
                {stat.company}
              </dt>
              <dd className="mt-3 text-[32px] font-semibold leading-none tracking-[-1.2px] tabular-nums text-agentos-ink">
                {stat.value}
              </dd>
              <p className="mt-2 text-[13px] leading-snug text-agentos-muted">{stat.desc}</p>
            </div>
          ))}
        </dl>

        <p className="mt-6 max-w-[620px] text-[14px] leading-[1.65] text-agentos-muted">
          {market.note}
        </p>
      </div>
    </section>
  );
}
