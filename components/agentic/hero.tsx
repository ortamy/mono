import Link from 'next/link';
import { HERO } from './copy';
import HeroConsole from './hero-console';
import Reveal from './reveal';
import { Accent } from './typography';

export default function Hero() {
  return (
    <section className="ag-hero" aria-labelledby="agentic-hero-title">
      <div className="ag-grid" aria-hidden="true" />
      <div className="ag-glow ag-glow--violet" aria-hidden="true" />
      <div className="ag-glow ag-glow--blue" aria-hidden="true" />

      <div className="ag-container relative z-10">
        <Reveal className="text-center">
          <span className="ag-badge">
            <span className="ag-badge-dot" aria-hidden="true" />
            {HERO.badge}
          </span>
        </Reveal>

        <Reveal delay={0.08}>
          <h1 id="agentic-hero-title" className="ag-h1">
            <Accent text={HERO.title} accent={HERO.accent} />
          </h1>
        </Reveal>

        <Reveal delay={0.16}>
          <p className="ag-hero-sub">{HERO.subtext}</p>
        </Reveal>

        <Reveal delay={0.24} className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href={HERO.ctaHref} className="ag-btn w-full sm:w-auto">
            {HERO.cta}
          </Link>
        </Reveal>

        <Reveal delay={0.32}>
          <HeroConsole />
        </Reveal>
      </div>
    </section>
  );
}
