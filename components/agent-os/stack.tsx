import type { AgentOsCopy } from './copy';
import { AGENT_OS_ICONS } from './icons';
import Reveal from './motion';

/** Stack + guarantees: the sentence is the section headline, kept verbatim. */
export default function Stack({ copy }: { copy: AgentOsCopy['stack'] }) {
  return (
    <section id="stack" aria-labelledby="agent-os-stack-title" className="scroll-mt-24 border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
          <Reveal>
            <div className="flex items-center gap-3">
              <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                {copy.label}
              </span>
            </div>
            <h2
              id="agent-os-stack-title"
              className="mt-5 max-w-[620px] text-balance text-[26px] font-semibold leading-[1.18] tracking-[-1.1px] text-agentos-ink sm:text-[34px] sm:tracking-[-1.4px]"
            >
              {copy.headline}
            </h2>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="grid grid-cols-2 gap-2">
              {copy.items.map((item, index) => (
                <div
                  key={item.name}
                  className="rounded-agentos border border-agentos-line bg-agentos-card p-4 transition-colors duration-200 hover:border-agentos-graphite"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9px] tabular-nums text-agentos-faint">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="h-1 w-1 rounded-full bg-agentos-neon-cyan" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-[15px] font-medium tracking-[-0.3px] text-agentos-ink">{item.name}</p>
                  <p className="mt-1 text-[11px] leading-[1.45] text-agentos-muted">{item.role}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {copy.guarantees.map((item, index) => {
            const Icon = AGENT_OS_ICONS[item.icon];

            return (
              <Reveal key={item.title} delay={0.12 + index * 0.05}>
                <div className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[14px] font-medium tracking-[-0.2px] text-agentos-ink">{item.title}</h3>
                  <p className="mt-1.5 text-[12px] leading-[1.6] text-agentos-muted">{item.text}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
