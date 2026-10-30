import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

export default function FaqSection({ lang }: { lang: AgenticLang }) {
  const { faq } = agenticCopy(lang);

  return (
    <section id="faq" className="border-b border-agentos-line" aria-labelledby="agentic-faq-title">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="agentic-faq-title" label={faq.label} title={faq.title} />

        <div className="mt-10 max-w-[800px] space-y-3">
          {faq.items.map((item, index) => (
            <details
              key={item.q}
              className="group rounded-agentos border border-agentos-line bg-agentos-card px-5 py-4"
              open={index === 0}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[2px] text-[15px] font-semibold text-agentos-ink transition-colors hover:text-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-card [&::-webkit-details-marker]:hidden">
                {item.q}
                <span
                  className="text-[18px] font-normal leading-none text-agentos-faint transition-transform group-open:rotate-45"
                  aria-hidden="true"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-[680px] text-[14px] leading-[1.65] text-agentos-muted">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
