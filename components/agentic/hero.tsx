import Link from 'next/link';
import { Sparkles } from 'lucide-react';

import BookingStoryboard from './booking-storyboard';
import { agenticCopy, type AgenticLang } from './copy';

/**
 * Splits the hero headline at the first sentence so the second sentence can use
 * the muted brand tone. The rendered text stays identical to the source copy.
 */
function HeroTitle({ text }: { text: string }) {
  const split = text.indexOf('. ');
  if (split === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, split + 1)}{' '}
      <span className="block text-agentos-muted">{text.slice(split + 2)}</span>
    </>
  );
}

export default function Hero({ lang }: { lang: AgenticLang }) {
  const { hero } = agenticCopy(lang);

  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 -top-40 h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle_at_center,rgba(10,10,10,0.05),transparent_65%)]"
      />

      <div className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10 lg:py-24 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
            <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
            {hero.badge}
          </span>

          <h1 className="mt-7 max-w-[640px] text-[38px] font-semibold leading-[1.05] tracking-[-1.6px] text-agentos-ink sm:text-[46px] xl:text-[50px]">
            <HeroTitle text={hero.title} />
          </h1>

          <p className="mt-6 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
            {hero.subtext}
          </p>

          <p className="mt-5 max-w-[560px] text-[12px] font-medium leading-[1.5] text-agentos-subtle">
            {hero.proofLine}
          </p>

          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <a
              href={hero.ctaHref}
              data-cta="hero-audit"
              className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {hero.cta}
            </a>
            <Link
              href={hero.demoHref}
              data-cta="hero-demo"
              className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {hero.ctaSecondary}
            </Link>
          </div>

          <p className="mt-3 text-sm text-agentos-subtle">{hero.ctaNote}</p>
        </div>

        <BookingStoryboard lang={lang} />
      </div>
    </section>
  );
}
