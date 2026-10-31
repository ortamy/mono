import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EnterpriseCopy, EnterpriseOffer } from './copy';
import Reveal from './motion';
import { SectionHeading } from './ui';

function OfferCard({ offer }: { offer: EnterpriseOffer }) {
  return (
    <article
      className={cn(
        'flex h-full flex-col rounded-agentos border p-6 sm:p-7',
        offer.featured
          ? 'border-[var(--mono-line-strong)] bg-agentos-soft'
          : 'border-agentos-line bg-agentos-card',
      )}
    >
      <div className="flex min-h-[18px] items-center justify-between gap-3">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {offer.phase}
        </span>
        {offer.badge ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-ink">
            <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />
            {offer.badge}
          </span>
        ) : null}
      </div>

      <h3 className="mt-6 text-[20px] font-semibold leading-[1.2] tracking-[-0.4px] text-agentos-ink">
        {offer.title}
      </h3>

      <p className="mt-3 flex items-baseline gap-1.5 tabular-nums">
        {offer.pricePrefix ? (
          <span className="text-[12px] text-agentos-muted">{offer.pricePrefix}</span>
        ) : null}
        <span className="text-[32px] font-semibold leading-none tracking-[-1.2px] text-agentos-ink">
          {offer.price}
        </span>
        {offer.priceSuffix ? (
          <span className="text-[12px] text-agentos-muted">{offer.priceSuffix}</span>
        ) : null}
      </p>

      <p className="mt-4 min-h-[44px] max-w-[280px] text-pretty text-[14px] leading-[1.6] text-agentos-muted">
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

      <p className="mt-auto pt-6 text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">
        {offer.note}
      </p>
    </article>
  );
}

/** "How we work." — the three paid phases of an enterprise engagement. */
export default function PricingSection({ copy }: { copy: EnterpriseCopy['pricing'] }) {
  const pricing = copy;

  return (
    <section
      id="engagements"
      aria-labelledby="enterprise-pricing-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="enterprise-pricing-title"
            index={pricing.index}
            label={pricing.label}
            title={pricing.title}
            lead={pricing.lead}
          />
        </Reveal>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {pricing.cards.map((offer, position) => (
            <Reveal key={offer.title} delay={0.06 + position * 0.08} className="h-full">
              <OfferCard offer={offer} />
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.24}>
          <p className="mt-8 border-t border-agentos-line pt-6 text-pretty text-[12px] leading-[1.65] text-agentos-subtle">
            {pricing.footnote}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
