import { agenticCopy, type AgenticLang } from './copy';

type CtaBandVariant = 'problem' | 'architecture' | 'useCases';

/**
 * Compact mid-page conversion point. One line of context, one action.
 * The page used to have a 5,000+ px stretch with no in-page CTA; these bands
 * close that gap without adding another full section.
 */
export default function CtaBand({ lang, variant }: { lang: AgenticLang; variant: CtaBandVariant }) {
  const { ctaBands } = agenticCopy(lang);
  const band = ctaBands[variant];

  return (
    <section aria-label={band.title} className="border-b border-agentos-line bg-agentos-soft">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-5 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-8">
        <div>
          <p className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">{band.title}</p>
          <p className="mt-1 max-w-[620px] text-[13px] leading-[1.55] text-agentos-muted">{band.body}</p>
        </div>
        <a
          href="#audit"
          data-cta={`band-${variant}`}
          className="inline-flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-soft"
        >
          {ctaBands.cta}
        </a>
      </div>
    </section>
  );
}
