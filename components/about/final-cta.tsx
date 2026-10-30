import { aboutCopy, type AboutLang } from './copy';

/**
 * Closing call to action on the inverted surface — the single accent the mono.
 * system allows. In the light theme it is a black band, in the dark theme a
 * light one; the button always sits on the opposite pair, so contrast holds in
 * both themes without colour variants.
 */
export default function FinalCta({ lang }: { lang: AboutLang }) {
  const { finalCta } = aboutCopy(lang);

  return (
    <section aria-labelledby="about-cta-title" className="bg-agentos-ink">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <h2
          id="about-cta-title"
          className="max-w-[640px] text-[30px] font-semibold leading-[1.1] tracking-[-1.4px] text-agentos-inverseInk sm:text-[42px]"
        >
          {finalCta.title}
        </h2>

        <a
          href={finalCta.ctaHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-12 w-full shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-inverseMuted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-inverseInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-ink sm:w-auto"
        >
          {finalCta.cta}
        </a>
      </div>
    </section>
  );
}
