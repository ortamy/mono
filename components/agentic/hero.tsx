import { Sparkles } from 'lucide-react';
import AgentDashboard from './agent-dashboard';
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

      <div className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12 lg:py-24 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
            <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
            {hero.badge}
          </span>

          <h1 className="mt-7 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[48px] xl:text-[54px]">
            <HeroTitle text={hero.title} />
          </h1>

          <p className="mt-6 max-w-[520px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
            {hero.subtext}
          </p>

          <div className="mt-9 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <a
              href={hero.ctaHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
            >
              {hero.cta}
            </a>
          </div>

          <p className="mt-2 text-sm text-agentos-subtle">{hero.ctaNote}</p>
        </div>

        <AgentDashboard lang={lang} />
      </div>
    </section>
  );
}
