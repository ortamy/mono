import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Reveal from '@/components/enterprise/motion';
import type { ArgusCopy } from './copy';

/** Final conversion block: the only fully inverted surface on the page. */
export default function FinalCta({ copy }: { copy: ArgusCopy['finalCta'] }) {
  return (
    <section aria-labelledby="argus-final-title" className="border-t border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-24">
        <Reveal>
          <div className="rounded-[12px] border border-[var(--mono-inverse-line)] bg-agentos-inverse px-6 py-14 text-center sm:px-12 sm:py-20">
            <p className="text-caption font-medium uppercase tracking-[0.14em] text-agentos-inverseMuted">
              {copy.eyebrow}
            </p>

            <h2
              id="argus-final-title"
              className="mx-auto mt-5 max-w-[680px] text-balance text-[32px] font-semibold leading-[1.04] tracking-[-1.6px] text-agentos-inverseInk sm:text-[48px] sm:tracking-[-2px]"
            >
              {copy.title}
            </h2>

            <p className="mx-auto mt-5 max-w-[540px] text-pretty text-[15px] leading-[1.65] text-agentos-inverseMuted sm:text-[17px]">
              {copy.subtext}
            </p>

            <div className="mt-8 flex justify-center">
              <Link
                href={copy.cta.href}
                className="group inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverseInk px-6 text-[14px] font-medium text-agentos-inverse transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-inverseInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-inverse sm:text-[15px]"
              >
                {copy.cta.label}
                <ArrowRight
                  size={16}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </div>

            <p className="mt-4 text-[12px] leading-[1.5] text-agentos-inverseMuted">{copy.note}</p>

            <ul className="mx-auto mt-10 flex max-w-[460px] flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-[var(--mono-inverse-line)] pt-6 text-caption uppercase tracking-[0.12em] text-agentos-inverseMuted">
              {copy.meta.map((item, position) => (
                <li key={item} className="flex items-center gap-3">
                  {position > 0 ? (
                    <span
                      className="h-1 w-1 rounded-full bg-[var(--mono-inverse-line)]"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
