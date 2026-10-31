import type { AgentOsCopy } from './copy';
import { AGENT_OS_ICONS } from './icons';
import Reveal from './motion';
import SectionHeading from './section-heading';

/**
 * "How we work." — the three paid phases of an Agent OS engagement.
 *
 * Deliberately minimal: phase, price, one sentence. The bento cards above carry
 * the explanation; this section only has to make the commercial shape clear
 * (audit → build → retain) without becoming a second pricing table.
 */
export default function Engagements({ copy }: { copy: AgentOsCopy['engagements'] }) {
  return (
    <section
      id="engagements"
      aria-labelledby="agent-os-engagements-title"
      className="scroll-mt-24 border-b border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <Reveal>
          <SectionHeading
            id="agent-os-engagements-title"
            label={copy.label}
            title={copy.title}
            lead={copy.lead}
          />
        </Reveal>

        <div className="mt-10 grid gap-3 lg:grid-cols-3">
          {copy.cards.map((card, index) => {
            const Icon = AGENT_OS_ICONS[card.icon];

            return (
              <Reveal key={card.title} delay={0.06 + index * 0.06} className="min-w-0">
                <article className="group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors duration-200 hover:border-agentos-graphite sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {card.phase}
                    </span>
                  </div>

                  <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.6px] text-agentos-ink">
                    {card.title}
                  </h3>

                  <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 tabular-nums">
                    {card.pricePrefix ? (
                      <span className="text-[12px] text-agentos-muted">{card.pricePrefix}</span>
                    ) : null}
                    <span className="text-[28px] font-semibold leading-none tracking-[-1px] text-agentos-ink">
                      {card.price}
                    </span>
                    {card.priceSuffix ? (
                      <span className="text-[12px] text-agentos-muted">{card.priceSuffix}</span>
                    ) : null}
                  </p>

                  <p className="mt-3 max-w-[300px] text-pretty text-[14px] leading-[1.65] text-agentos-muted">
                    {card.text}
                  </p>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
