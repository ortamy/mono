import { Check, X } from 'lucide-react';
import type { AgentOsCopy } from './copy';
import Reveal from './motion';
import SectionHeading from './section-heading';

/** "SaaS graveyard" section: the old stack on the left, the OS on the right. */
export default function Problem({ copy }: { copy: AgentOsCopy['problem'] }) {
  return (
    <section id="problem" aria-labelledby="agent-os-problem-title" className="scroll-mt-24 border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <Reveal>
          <SectionHeading
            id="agent-os-problem-title"
            label={copy.label}
            title={copy.title}
            lead={copy.text}
          />
        </Reveal>

        <div className="mt-10 grid gap-3 lg:grid-cols-2">
          <Reveal delay={0.06}>
            <article className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-agentos-faint">
                  {copy.before.label}
                </span>
                <span className="h-px flex-1 bg-agentos-line" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">
                {copy.before.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-agentos-subtle">{copy.before.note}</p>

              <ul className="mt-5 flex-1">
                {copy.before.rows.map((row) => (
                  <li
                    key={row.title}
                    className="flex items-center gap-2.5 border-b border-agentos-line py-2.5 last:border-b-0"
                  >
                    <span className="flex h-5 w-5 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-faint">
                      <X size={10} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-agentos-muted">{row.title}</span>
                    <span className="hidden flex-none font-mono text-[9px] uppercase tracking-[0.08em] text-agentos-faint sm:inline">
                      {row.meta}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          </Reveal>

          <Reveal delay={0.12}>
            <article className="flex h-full flex-col rounded-agentos border border-agentos-graphite bg-agentos-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-agentos-neon-violet">
                  {copy.after.label}
                </span>
                <span className="h-px flex-1 bg-agentos-line" aria-hidden="true" />
                <span className="h-1 w-1 rounded-full bg-agentos-neon-cyan" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">
                {copy.after.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-agentos-subtle">{copy.after.note}</p>

              <ul className="mt-5 flex-1">
                {copy.after.rows.map((row) => (
                  <li
                    key={row.title}
                    className="flex items-center gap-2.5 border-b border-agentos-line py-2.5 last:border-b-0"
                  >
                    <span className="flex h-5 w-5 flex-none items-center justify-center rounded-control border border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft text-agentos-neon-cyan">
                      <Check size={10} strokeWidth={2} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-agentos-ink">{row.title}</span>
                    <span className="hidden flex-none font-mono text-[9px] uppercase tracking-[0.08em] text-agentos-faint sm:inline">
                      {row.meta}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 rounded-control border border-agentos-line bg-agentos-bg p-3">
                <div className="flex items-center justify-between gap-3 font-mono text-[9px] uppercase tracking-[0.1em] text-agentos-faint">
                  <span>{copy.after.footerLabel}</span>
                  <span className="flex items-center gap-1.5 text-agentos-neon-cyan">
                    <span className="h-1 w-1 rounded-full bg-agentos-neon-cyan" aria-hidden="true" />
                    {copy.after.footerValue}
                  </span>
                </div>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
