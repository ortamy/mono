import { cn } from '@/lib/utils';
import { aboutCopy, type AboutLang } from './copy';

/**
 * Asymmetric bento of the four operating principles.
 *
 * Editorial bento: the 7/5 split alternates between the rows so the grid reads
 * as built rather than generated, while every tile keeps the /ai-agents/clinics-hotels card
 * language — hairline border, mono index, hover lift and ink border.
 */
export default function PrinciplesSection({ lang }: { lang: AboutLang }) {
  const { principles } = aboutCopy(lang);

  return (
    <section aria-labelledby="about-principles-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">
          / {principles.label}
        </p>
        <h2
          id="about-principles-title"
          className="mt-4 max-w-[780px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
        >
          {principles.title}
        </h2>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          {principles.items.map((item, index) => {
            const wide = index % 4 === 0 || index % 4 === 3;

            return (
              <article
                key={item.title}
                className={cn(
                  'group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition duration-150 hover:-translate-y-1 hover:border-agentos-ink hover:shadow-lg motion-reduce:hover:translate-y-0 sm:p-7',
                  wide ? 'lg:col-span-7' : 'lg:col-span-5',
                )}
              >
                <span className="font-mono text-[11px] tabular-nums text-agentos-faint">
                  {String(index + 1).padStart(2, '0')}
                </span>

                <h3 className="mt-6 max-w-[420px] text-[20px] font-semibold leading-[1.2] tracking-[-0.6px] text-agentos-ink sm:text-[22px]">
                  {item.title}
                </h3>
                <p className="mt-3 max-w-[440px] text-[14px] leading-[1.65] text-agentos-muted sm:text-[15px]">
                  {item.body}
                </p>

                <div className="mt-auto pt-8" aria-hidden="true">
                  <div className="h-px w-full bg-agentos-line" />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
