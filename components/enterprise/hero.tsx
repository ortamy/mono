import { ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import AgentNetwork from './agent-network';
import type { EnterpriseCopy } from './copy';
import Reveal from './motion';

/** Hero: offer on the left, always-dark control-plane mockup on the right. */
export default function Hero({ copy }: { copy: EnterpriseCopy['hero'] }) {
  const hero = copy;

  return (
    <section aria-labelledby="enterprise-hero-title" className="scroll-mt-24">
      <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,450px)] lg:gap-16 lg:py-24">
        <div className="min-w-0">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
              <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />
              {hero.badge}
            </span>
          </Reveal>

          <Reveal delay={0.06}>
            <h1
              id="enterprise-hero-title"
              className="mt-7 max-w-[660px] text-balance text-[38px] font-semibold leading-[1.02] tracking-[-1.8px] text-agentos-ink sm:text-[52px] sm:tracking-[-2.2px] xl:text-[60px]"
            >
              {hero.titleLead}{' '}
              <span className="block text-agentos-muted">{hero.titleRest}</span>
            </h1>
          </Reveal>

          <Reveal delay={0.12}>
            <p className="mt-6 max-w-[560px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {hero.subtext}
            </p>
          </Reveal>

          <Reveal delay={0.18}>
            <div className="mt-8 flex flex-col items-start gap-4">
              <a
                href={hero.cta.href}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  'group inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[14px] font-medium text-agentos-inverseInk sm:text-[15px]',
                  'transition-colors hover:bg-agentos-graphite',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                )}
              >
                {hero.cta.label}
                <ArrowRight
                  size={16}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </a>

              <ul className="flex flex-col gap-2 text-[12px] leading-[1.5] text-agentos-subtle sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
                {hero.proof.map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Check
                      size={13}
                      strokeWidth={1.8}
                      aria-hidden="true"
                      className="shrink-0 text-agentos-ink"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>

        <div className="min-w-0">
          <AgentNetwork network={hero.network} visualSr={hero.visualSr} />
        </div>
      </div>
    </section>
  );
}
