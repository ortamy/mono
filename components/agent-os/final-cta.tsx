import type { AgentOsCopy } from './copy';
import { PRIMARY_CTA } from './hero';
import Reveal from './motion';

/** Closing band: one decision, one link, no form friction. */
export default function FinalCta({ copy }: { copy: AgentOsCopy['final'] }) {
  return (
    <section aria-labelledby="agent-os-final-title" className="relative overflow-hidden">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card px-5 py-12 sm:px-10 sm:py-16">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 flex h-px"
            >
              <span className="w-1/2 bg-agentos-neon-violet" />
              <span className="w-1/2 bg-agentos-neon-cyan" />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,var(--agentos-neon-violet-soft),transparent_70%)] blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,var(--agentos-neon-cyan-soft),transparent_70%)] blur-2xl"
            />

            <div className="relative mx-auto max-w-[720px] text-center">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-agentos-faint">
                {copy.label}
              </p>
              <h2
                id="agent-os-final-title"
                className="mt-4 text-balance text-[30px] font-semibold leading-[1.08] tracking-[-1.4px] text-agentos-ink sm:text-[44px] sm:tracking-[-1.9px]"
              >
                {copy.title}
              </h2>
              <p className="mx-auto mt-5 max-w-[560px] text-pretty text-[14px] leading-[1.65] text-agentos-muted sm:text-[16px]">
                {copy.text}
              </p>

              <div className="mt-8 flex justify-center">
                <a
                  href={copy.cta.href}
                  target="_blank"
                  rel="noreferrer"
                  className={PRIMARY_CTA}
                >
                  {copy.cta.label}
                </a>
              </div>

              <p className="mt-4 text-[11px] leading-[1.5] text-agentos-subtle">{copy.note}</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
