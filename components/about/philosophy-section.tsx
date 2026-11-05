import { aboutCopy, type AboutLang } from './copy';

/**
 * Manifesto block. The clause before the colon is set in ink and the rest stays
 * muted — the same typographic move as the /ai-agents/clinics-hotels Problem cards, applied to a
 * single long-form paragraph so the argument is scannable before it is read.
 */
export default function PhilosophySection({ lang }: { lang: AboutLang }) {
  const { philosophy } = aboutCopy(lang);

  return (
    <section aria-labelledby="about-philosophy-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">
              / {philosophy.label}
            </p>
            <h2
              id="about-philosophy-title"
              className="mt-4 max-w-[420px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[40px]"
            >
              {philosophy.title}
            </h2>
          </div>

          <div className="lg:col-span-7 lg:border-l lg:border-agentos-line lg:pl-10">
            <p className="max-w-[620px] text-[17px] leading-[1.75] text-agentos-muted sm:text-[19px] sm:leading-[1.72]">
              <strong className="font-semibold text-agentos-ink">{philosophy.lead}</strong>{' '}
              {philosophy.body}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
