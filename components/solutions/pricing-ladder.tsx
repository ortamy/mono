import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { OFFER_LADDER } from '@/data/offers';
import { cn } from '@/lib/utils';
import type { SolutionsLang } from './copy';

/**
 * Unified pricing ladder: three levels, one component, two pages.
 *
 * The same block renders on the home page (as the studio's opening pitch) and
 * on /for-small-business (as the hub's pricing section). Prices, hrefs and the feature
 * lists come from data/offers.ts — this file only decides the layout, so the
 * home page and the hub cannot drift apart again.
 *
 * `onHub` switches the SMB card from a link back to /for-small-business (which would be
 * a self-navigation from the hub) to the #offer anchor on the same page.
 *
 * Colour rules (docs/ui/RULES.md): only `agentos.*` tokens, the "popular" card
 * is marked with `border-agentos-ink` plus a badge strip rather than a new hue,
 * and the arrow is a lucide icon, not a text glyph.
 */
export default function PricingLadder({
  lang,
  onHub = false,
  className,
}: {
  lang: SolutionsLang;
  onHub?: boolean;
  /** Header block is optional: on the hub the section heading above already introduces it. */
  className?: string;
}) {
  const copy = OFFER_LADDER[lang];

  return (
    <div className={className}>
      <div className="grid gap-4 md:grid-cols-3">
        {copy.tiers.map((tier) => {
          const href = onHub && tier.id === 'smb' ? '#offer' : tier.href;

          return (
            <article
              key={tier.id}
              className={cn(
                'relative flex flex-col rounded-agentos border bg-agentos-card p-6',
                tier.popular ? 'border-agentos-ink' : 'border-agentos-line',
              )}
            >
              {tier.popular ? (
                <span className="absolute inset-x-0 top-0 rounded-t-agentos border-b border-agentos-ink bg-agentos-ink px-4 py-1.5 text-center text-[10.5px] font-medium uppercase tracking-[0.1em] text-agentos-inverseInk">
                  {copy.popular}
                </span>
              ) : null}

              <div className={tier.popular ? 'pt-8' : ''}>
                <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
                  {tier.target}
                </p>
                <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.5px] text-agentos-ink">
                  {tier.title}
                </h3>
                <p className="mt-3 whitespace-nowrap text-[17px] font-semibold tabular-nums tracking-[-0.4px] text-agentos-ink">
                  {tier.price}
                </p>
              </div>

              <ul className="mt-5 flex-1 space-y-2.5">
                {tier.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex gap-2.5 text-[13.5px] leading-[1.5] text-agentos-muted"
                  >
                    <ArrowRight
                      size={13}
                      strokeWidth={2}
                      className="mt-1 shrink-0 text-agentos-ink"
                      aria-hidden="true"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={href}
                className="mt-6 inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-[13.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {tier.cta}
                <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
              </Link>
            </article>
          );
        })}
      </div>

      <p className="mt-5 max-w-[720px] text-[12.5px] leading-[1.6] text-agentos-faint">
        {copy.footnote}
      </p>
    </div>
  );
}
