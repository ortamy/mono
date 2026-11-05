import { publicPath } from '@/lib/site';
import { aboutCopy, FOUNDER_NAME, FOUNDER_ROLE, type AboutLang } from './copy';

/** Portrait lives in public/images; publicPath keeps deploy sub-path support. */
const FOUNDER_PHOTO = publicPath('/images/founder.jpg');

/**
 * Centred founder hero: portrait, signature line (name + role), then the
 * manifesto headline. No badge and no decorative gradient — the portrait and
 * the type are the only accents, as on /ai-agents/clinics-hotels.
 */
export default function Hero({ lang }: { lang: AboutLang }) {
  const { hero } = aboutCopy(lang);

  return (
    <section aria-labelledby="about-hero-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[900px] px-5 pb-16 pt-14 text-center sm:px-8 sm:pb-20 sm:pt-20">
        {/* eslint-disable-next-line @next/next/no-img-element -- статика из public/: publicPath нужен для деплоя в подкаталог */}
        <img
          src={FOUNDER_PHOTO}
          alt={hero.photoAlt}
          width={144}
          height={144}
          decoding="async"
          className="mx-auto h-28 w-28 rounded-full border border-agentos-line object-cover grayscale sm:h-36 sm:w-36"
        />

        <p className="mt-7 font-mono text-[11px] uppercase leading-none tracking-[0.18em] text-agentos-ink sm:text-[12px]">
          {FOUNDER_NAME}
        </p>
        <p className="mt-2 font-mono text-[11px] uppercase leading-none tracking-[0.18em] text-agentos-subtle sm:text-[12px]">
          {FOUNDER_ROLE}
        </p>

        {/* 27/40/46/58 px is tuned to the longest line of the RU headline: at
            34 px the balanced wrap breaks inside "AI-системы" (right after the
            hyphen), which reads as a typo. These sizes keep the sentence on
            three clean lines from 375 px up. */}
        <h1
          id="about-hero-title"
          className="mx-auto mt-8 max-w-[840px] text-balance text-[27px] font-semibold leading-[1.08] tracking-[-2.1px] text-agentos-ink sm:mt-10 sm:text-[40px] sm:leading-[1.05] sm:tracking-[-2px] md:text-[46px] md:tracking-[-2.2px] lg:text-[58px] lg:tracking-[-2.8px]"
        >
          {hero.titleLead}{' '}
          <span className="block text-agentos-muted">{hero.titleTail}</span>
        </h1>

        <p className="mx-auto mt-6 max-w-[560px] text-balance text-[15px] leading-[1.65] text-agentos-muted sm:mt-7 sm:text-[17px]">
          {hero.subtext}
        </p>

        <div className="mt-9 flex justify-center">
          <a
            href={hero.ctaHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {hero.cta}
          </a>
        </div>
      </div>
    </section>
  );
}
