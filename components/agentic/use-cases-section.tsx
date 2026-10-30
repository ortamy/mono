import { Hotel, Stethoscope, Wrench } from 'lucide-react';
import { agenticCopy, type AgenticLang } from './copy';
import SectionHeading from './section-heading';

const CASE_ICONS = {
  clinic: Stethoscope,
  hotel: Hotel,
  service: Wrench,
};

export default function UseCasesSection({ lang }: { lang: AgenticLang }) {
  const { useCases } = agenticCopy(lang);

  return (
    <section
      id="use-cases"
      className="border-b border-agentos-line"
      aria-labelledby="agentic-use-cases-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="agentic-use-cases-title"
          label={useCases.label}
          title={useCases.title}
        />

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {useCases.cases.map((item, index) => {
            const Icon = CASE_ICONS[item.icon];

            return (
              <article
                key={item.title}
                className="group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-agentos-ink hover:shadow-lg sm:p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                    aria-hidden="true"
                  >
                    <Icon size={18} strokeWidth={1.6} />
                  </span>
                  <span className="text-[12px] font-medium tabular-nums text-agentos-faint">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                </div>

                <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                  {item.title}
                </h3>
                <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{item.body}</p>

                <ul
                  className="mt-auto flex flex-wrap gap-2 border-t border-agentos-line pt-5"
                  aria-label={item.title}
                >
                  {item.tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-full border border-agentos-line px-3 py-1 text-xs font-medium leading-none text-agentos-ink"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
