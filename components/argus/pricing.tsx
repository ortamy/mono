import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import Reveal from '@/components/enterprise/motion';
import { SectionHeading } from '@/components/enterprise/ui';
import type { ArgusCopy, ArgusOffer } from './copy';

function OfferCard({ offer }: { offer: ArgusOffer }) {
  const featured = Boolean(offer.featured);

  return (
    <article
      className={cn(
        'flex h-full flex-col rounded-agentos border p-6 sm:p-7',
        featured
          ? 'border-[var(--mono-line-strong)] bg-agentos-soft'
          : 'border-agentos-line bg-agentos-card',
      )}
    >
      <div className="flex min-h-[18px] items-center justify-between gap-3">
        <span className="text-caption font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {offer.phase}
        </span>
        {offer.badge ? (
          <span className="inline-flex items-center gap-1.5 text-caption font-medium uppercase tracking-[0.1em] text-agentos-ink">
            <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />
            {offer.badge}
          </span>
        ) : null}
      </div>

      <h3 className="mt-6 text-[20px] font-semibold leading-[1.2] tracking-[-0.4px] text-agentos-ink">
        {offer.title}
      </h3>

      <p className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
        {offer.pricePrefix ? (
          <span className="text-[12px] text-agentos-muted">{offer.pricePrefix}</span>
        ) : null}
        <span className="text-[36px] font-semibold leading-none tracking-[-1.4px] text-agentos-ink sm:text-[40px]">
          {offer.price}
        </span>
        {offer.priceSuffix ? (
          <span className="text-[12px] text-agentos-muted">{offer.priceSuffix}</span>
        ) : null}
      </p>
      <p className="mt-2 font-['DM_Mono'] text-caption text-agentos-muted">{offer.priceNote}</p>

      <p className="mt-4 min-h-[44px] max-w-[360px] text-pretty text-[14px] leading-[1.6] text-agentos-muted">
        {offer.description}
      </p>

      <ul className="mt-6 space-y-2.5 border-t border-agentos-line pt-5">
        {offer.deliverables.map((item) => (
          <li key={item} className="flex gap-2.5 text-[13px] leading-[1.5] text-agentos-muted">
            <Check
              size={14}
              strokeWidth={1.8}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-agentos-subtle"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        <p className="text-meta uppercase tracking-[0.1em] text-agentos-subtle">{offer.note}</p>
        <Link
          href={offer.cta.href}
          className={cn(
            'group mt-3 inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control px-5 text-[13px] font-medium transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
            featured
              ? 'bg-agentos-ink text-agentos-inverseInk hover:bg-agentos-graphite'
              : 'border border-agentos-line bg-agentos-card text-agentos-ink hover:bg-agentos-soft',
          )}
        >
          {offer.cta.label}
          <ArrowRight
            size={15}
            strokeWidth={1.8}
            aria-hidden="true"
            className="transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      </div>
    </article>
  );
}

/** Section 04: one fixed-scope deployment and one custom enterprise engagement. */
export default function Pricing({ copy }: { copy: ArgusCopy['pricing'] }) {
  return (
    <section
      id="pricing"
      aria-labelledby="argus-pricing-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="argus-pricing-title"
            index={copy.index}
            label={copy.label}
            title={copy.title}
            lead={copy.lead}
          />
        </Reveal>

        <div className="mt-12 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          {copy.cards.map((offer, position) => (
            <Reveal key={offer.title} delay={0.06 + position * 0.08} className="h-full">
              <OfferCard offer={offer} />
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.24}>
          <p className="mt-8 border-t border-agentos-line pt-6 text-pretty text-[12px] leading-[1.65] text-agentos-subtle">
            {copy.footnote}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
