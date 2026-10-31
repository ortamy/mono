import { cn } from '@/lib/utils';
import type { EnterpriseCopy } from './copy';
import { ENTERPRISE_ICONS } from './icons';
import Reveal from './motion';
import { SectionHeading } from './ui';

/** "The SaaS Era is Over." — three monochrome ledger cards, no boxes or shadows. */
export default function ProblemSection({ copy }: { copy: EnterpriseCopy['problem'] }) {
  const problem = copy;

  return (
    <section
      id="problem"
      aria-labelledby="enterprise-problem-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="enterprise-problem-title"
            index={problem.index}
            label={problem.label}
            title={problem.title}
          />
        </Reveal>

        <div className="mt-4 grid lg:grid-cols-3">
          {problem.cards.map((card, position) => {
            const Icon = ENTERPRISE_ICONS[card.icon];

            return (
              <Reveal
                key={card.title}
                delay={0.06 + position * 0.08}
                className={cn(
                  'flex flex-col py-8 lg:min-h-[220px] lg:py-0',
                  position > 0 && 'border-t border-agentos-line lg:border-l lg:border-t-0',
                  position === 0 && 'lg:pr-8',
                  position === 1 && 'lg:px-8',
                  position === 2 && 'lg:pl-8',
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-[11px] font-medium tabular-nums text-agentos-subtle"
                    aria-hidden="true"
                  >
                    {String(position + 1).padStart(2, '0')}
                  </span>
                  <Icon
                    size={18}
                    strokeWidth={1.6}
                    className="text-agentos-muted"
                    aria-hidden="true"
                  />
                </div>

                <h3 className="mt-10 text-[20px] font-semibold leading-[1.2] tracking-[-0.4px] text-agentos-ink">
                  {card.title}
                </h3>
                <p className="mt-3 max-w-[300px] text-pretty text-[14px] leading-[1.65] text-agentos-muted">
                  {card.text}
                </p>
              </Reveal>
            );
          })}
        </div>

        <Reveal delay={0.22}>
          <p className="mt-8 border-t border-agentos-line pt-6 text-[13px] leading-[1.6] text-agentos-subtle">
            {problem.footnote}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
