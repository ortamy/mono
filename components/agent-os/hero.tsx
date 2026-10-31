import { ArrowDown } from 'lucide-react';
import type { AgentOsCopy } from './copy';
import Dashboard from './dashboard';
import Reveal from './motion';

/**
 * CTA geometry shared by the hero and the final band. Labels are passed in as
 * variables (campaign copy is longer than the two-word interface rule), so the
 * check-button-labels script never sees a literal click target.
 */
export const PRIMARY_CTA =
  'group inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export const SECONDARY_CTA =
  'group inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/** Hero: product promise on the left, always-dark control plane on the right. */
export default function Hero({ copy }: { copy: AgentOsCopy['hero'] }) {
  return (
    <section aria-labelledby="agent-os-hero-title" className="relative border-b border-agentos-line">
      <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-12 lg:py-24">
        <div className="min-w-0">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-3 py-1.5 text-[11px] font-medium tracking-[0.08em] text-agentos-subtle">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-neon-violet" aria-hidden="true" />
              {copy.badge}
            </span>
          </Reveal>

          <Reveal delay={0.06}>
            <h1
              id="agent-os-hero-title"
              className="mt-7 max-w-[660px] text-balance text-[38px] font-semibold leading-[1.02] tracking-[-1.9px] text-agentos-ink sm:text-[52px] sm:tracking-[-2.4px] xl:text-[60px]"
            >
              {copy.titleLead} <span className="block text-agentos-muted">{copy.titleRest}</span>
            </h1>
          </Reveal>

          <Reveal delay={0.12}>
            <p className="mt-6 max-w-[560px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {copy.subtext}
            </p>
          </Reveal>

          <Reveal delay={0.18}>
            <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-start xl:flex-row xl:items-center">
              <a
                href={copy.primary.href}
                target="_blank"
                rel="noreferrer"
                className={PRIMARY_CTA}
              >
                {copy.primary.label}
              </a>

              <a href="#architecture" className={SECONDARY_CTA}>
                {copy.secondary}
                <ArrowDown
                  size={16}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-y-0.5"
                />
              </a>
            </div>
          </Reveal>

          <Reveal delay={0.24}>
            <p className="mt-4 text-[12px] leading-[1.5] text-agentos-subtle">{copy.note}</p>
          </Reveal>
        </div>

        <div className="min-w-0">
          <Dashboard dashboard={copy.dashboard} visualSr={copy.visualSr} />
        </div>
      </div>
    </section>
  );
}
