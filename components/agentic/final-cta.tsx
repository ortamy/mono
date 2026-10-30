import Link from 'next/link';
import { FINAL_CTA } from './copy';

export default function FinalCta() {
  return (
    <section id="book" className="scroll-mt-20" aria-labelledby="agentic-cta-title">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-10">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
                / {FINAL_CTA.label}
              </p>
              <h3
                id="agentic-cta-title"
                className="mt-4 max-w-[640px] text-[30px] font-semibold leading-[1.1] tracking-[-1.4px] text-agentos-ink sm:text-[40px]"
              >
                {FINAL_CTA.title}
              </h3>
              <p className="mt-5 max-w-[540px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                {FINAL_CTA.subtext}
              </p>
            </div>

            <Link
              href={FINAL_CTA.ctaHref}
              className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
            >
              {FINAL_CTA.cta}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
