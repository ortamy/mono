import { Check, RotateCcw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AgentOsCopy } from './copy';
import { AGENT_OS_ICONS } from './icons';
import Reveal from './motion';
import SectionHeading from './section-heading';

/** The four OS primitives as an asymmetric bento grid, not four equal tiles. */
export default function Metaphor({ copy }: { copy: AgentOsCopy['metaphor'] }) {
  const spans = ['lg:col-span-3', 'lg:col-span-3', 'lg:col-span-2', 'lg:col-span-4'];

  return (
    <section id="model" aria-labelledby="agent-os-model-title" className="scroll-mt-24 border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <Reveal>
          <SectionHeading
            id="agent-os-model-title"
            label={copy.label}
            title={copy.title}
            lead={copy.text}
          />
        </Reveal>

        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {copy.cards.map((card, index) => {
            const Icon = AGENT_OS_ICONS[card.icon];

            return (
              <Reveal key={card.title} delay={index * 0.06} className={cn('min-w-0', spans[index])}>
                <article className="group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors duration-200 hover:border-agentos-graphite sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-faint">
                      {card.tag}
                    </span>
                  </div>

                  <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.6px] text-agentos-ink">
                    {card.title}
                  </h3>
                  <p className="mt-2 max-w-[480px] text-[14px] leading-[1.65] text-agentos-muted">
                    {card.text}
                  </p>

                  <div className="mt-auto pt-6" aria-hidden="true">
                    <CardVisual index={index} />
                  </div>

                  <p className="mt-3 border-t border-agentos-line pt-3 font-mono text-[10px] leading-[1.5] text-agentos-faint">
                    {card.detail}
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

/**
 * A small, language-neutral diagram per card. The cards already carry the copy;
 * these marks only make the OS metaphor visible at a glance.
 */
function CardVisual({ index }: { index: number }) {
  if (index === 0) {
    return (
      <div className="space-y-2">
        {[82, 58, 34].map((value, bar) => (
          <div key={value}>
            <div className="flex items-center justify-between font-mono text-[9px] text-agentos-faint">
              <span>{String(bar + 1).padStart(2, '0')}</span>
              <span className="tabular-nums">{value}%</span>
            </div>
            <div className="mt-1 h-px w-full bg-agentos-line">
              <div
                className={cn('h-full', bar === 0 ? 'bg-agentos-neon-violet' : 'bg-agentos-ink')}
                style={{ width: `${value}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (index === 1) {
    return (
      <div className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 6 }, (_, cell) => (
          <div
            key={cell}
            className="flex items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-bg px-2 py-1.5"
          >
            <span
              className={cn(
                'h-1 w-1 flex-none rounded-full',
                cell < 3 ? 'bg-agentos-neon-cyan' : 'bg-agentos-faint',
              )}
            />
            <span className="h-px flex-1 bg-agentos-line" />
          </div>
        ))}
      </div>
    );
  }

  if (index === 2) {
    return (
      <div className="rounded-control border border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="h-1 w-10 rounded-full bg-agentos-neon-cyan" />
          <div className="flex gap-1">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-control border border-agentos-neon-cyan-line bg-agentos-bg text-agentos-neon-cyan">
              <Check size={11} strokeWidth={2} />
            </span>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-muted">
              <X size={11} strokeWidth={2} />
            </span>
          </div>
        </div>
        <div className="mt-2 h-px w-full bg-agentos-neon-cyan-line">
          <div className="h-full w-1/2 bg-agentos-neon-cyan" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {Array.from({ length: 3 }, (_, row) => (
        <div
          key={row}
          className="flex items-center gap-2 rounded-control border border-agentos-line bg-agentos-bg px-2.5 py-1.5"
        >
          <span className="h-1 w-1 flex-none rounded-full bg-agentos-neon-violet" />
          <span className="h-px flex-1 bg-agentos-line" />
          <RotateCcw size={10} strokeWidth={1.7} className="text-agentos-faint" />
        </div>
      ))}
    </div>
  );
}
