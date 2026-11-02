import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import Reveal from '@/components/enterprise/motion';
import type { ArgusCopy } from './copy';
import SecurityConsole from './security-console';

/** Hero: the offer on the left, the blocked-injection console on the right. */
export default function Hero({ copy }: { copy: ArgusCopy }) {
  const { hero } = copy;

  return (
    <section aria-labelledby="argus-hero-title" className="scroll-mt-24">
      <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,470px)] lg:gap-16 lg:pb-20 lg:pt-24">
        <div className="min-w-0">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
              <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />
              {hero.badge}
            </span>
          </Reveal>

          <Reveal delay={0.06}>
            <h1
              id="argus-hero-title"
              className="mt-7 max-w-[680px] text-balance text-[38px] font-semibold leading-[1.02] tracking-[-1.8px] text-agentos-ink sm:text-[52px] sm:tracking-[-2.2px] xl:text-[60px]"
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
              <Link
                href={hero.cta.href}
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
              </Link>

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
          <SecurityConsole console={hero.console} />
        </div>
      </div>
    </section>
  );
}
