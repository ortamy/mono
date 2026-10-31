import { Fragment } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AgentOsCopy } from './copy';
import Reveal from './motion';
import SectionHeading from './section-heading';

/**
 * /agent-os #architecture — the section the hero's secondary CTA jumps to.
 * It shows the same three-stage contract as the hero mockup, but at readable
 * size: kernel plan, agent execution, human interrupt, then audit.
 */
export default function Architecture({ copy }: { copy: AgentOsCopy['architecture'] }) {
  return (
    <section
      id="architecture"
      aria-labelledby="agent-os-architecture-title"
      className="scroll-mt-24 border-b border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <Reveal>
          <SectionHeading
            id="agent-os-architecture-title"
            label={copy.label}
            title={copy.title}
            lead={copy.lead}
          />
        </Reveal>

        <div className="mt-10 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Reveal delay={0.06}>
            <div className="h-full rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-faint">
                <span>{copy.flowLabel}</span>
                <span className="tabular-nums">01 → 06</span>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-hidden="true">
                {copy.flow.map((step, index) => (
                  <Fragment key={step}>
                    <span
                      className={cn(
                        'rounded-control border px-2 py-1 font-mono text-[10px] leading-none',
                        index === 1 || index === 3 || index === 4
                          ? 'border-agentos-neon-violet-line bg-agentos-neon-violet-soft text-agentos-neon-violet'
                          : 'border-agentos-line bg-agentos-bg text-agentos-muted',
                      )}
                    >
                      {step}
                    </span>
                    {index < copy.flow.length - 1 ? (
                      <ArrowRight size={10} strokeWidth={1.7} className="flex-none text-agentos-faint" />
                    ) : null}
                  </Fragment>
                ))}
              </div>

              <ul className="mt-5 space-y-2 border-t border-agentos-line pt-5">
                {copy.contract.map((item) => (
                  <li key={item} className="flex gap-2.5 text-[13px] leading-[1.6] text-agentos-muted">
                    <span
                      aria-hidden="true"
                      className="mt-[7px] h-1.5 w-1.5 flex-none rounded-full bg-agentos-neon-violet"
                    />
                    <span className="min-w-0 text-pretty">{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-7">
                {copy.layers.map((layer, index) => (
                  <div
                    key={layer.step}
                    className="relative grid grid-cols-[36px_minmax(0,1fr)] gap-4 border-t border-agentos-line py-5 first:border-t-0 first:pt-0 last:pb-0"
                  >
                    <div className="relative flex justify-center">
                      <span
                        className={cn(
                          'relative z-10 flex h-8 w-8 items-center justify-center rounded-full border bg-agentos-bg font-mono text-[10px] tabular-nums',
                          index === 0
                            ? 'border-agentos-neon-violet-line text-agentos-neon-violet'
                            : index === 2
                              ? 'border-agentos-neon-cyan-line text-agentos-neon-cyan'
                              : 'border-agentos-line text-agentos-muted',
                        )}
                      >
                        {layer.step}
                      </span>
                      {index < copy.layers.length - 1 ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-1/2 top-8 h-[calc(100%-2rem)] w-px -translate-x-1/2 bg-agentos-line"
                        />
                      ) : null}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-faint">
                          {layer.label}
                        </span>
                        <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink sm:text-[20px]">
                          {layer.title}
                        </h3>
                      </div>
                      <p className="mt-2 max-w-[560px] text-[14px] leading-[1.65] text-agentos-muted">
                        {layer.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.12}>
            <aside className="flex h-full min-w-0 flex-col gap-4">
              <div className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-faint">
                  {copy.specsLabel}
                </p>
                <dl className="mt-4 space-y-3">
                  {copy.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex items-baseline justify-between gap-3 border-b border-agentos-line pb-3 last:border-0 last:pb-0"
                    >
                      <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                        {spec.label}
                      </dt>
                      <dd className="text-right text-[12px] font-medium text-agentos-ink">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <p className="text-pretty text-[12px] leading-[1.65] text-agentos-subtle">{copy.note}</p>
            </aside>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
