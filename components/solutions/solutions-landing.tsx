import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Layers,
  Link2,
  Monitor,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import site from '@/data/site.json';
import ContactForm from '@/components/shop/contact-form';
import HeroMockup from './hero-mockup';
import FreemiumBlock from './freemium-block';
import PricingLadder from './pricing-ladder';
import { solutionsCopy, type SolutionsLang } from './copy';

/**
 * Body of the /for-small-business hub — the merged successor of /system and /product.
 *
 * Page order is the sales order, not a menu dump:
 *  hero → level ladder → SMB core offer → what's included → freemium →
 *  process → Agent OS upsell → Enterprise upsell → demos → proof → FAQ → CTA.
 *
 * Two deliberate choices:
 *  1. The ladder sits right after the hero. It is the one block that lets a
 *     visitor self-select an entry point without a call, and the SMB card
 *     anchors to #offer on the same page instead of navigating away.
 *  2. Prices are never typed here. The SMB number comes from data/site.json
 *     (`system_offer`), the three levels come from data/offers.ts. A second copy
 *     of a price is exactly how the site ended up with five price lists.
 *
 * Everything renders on the server: no state, no handlers, all links valid — so
 * the page ships whole in HTML for SEO and for the static export.
 */

const INCLUDES_ICONS: readonly LucideIcon[] = [Monitor, Bot, Send, Link2];

/** `$1,000` — the amount comes from data/site.json, never from the copy. */
function usd(value: number): string {
  return `$${new Intl.NumberFormat('en-US').format(value)}`;
}

function SectionHeading({ id, label, title, lead }: { id: string; label: string; title: string; lead?: string }) {
  return (
    <>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ {label}</p>
      <h2
        id={id}
        className="mt-4 max-w-[780px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
      >
        {title}
      </h2>
      {lead ? (
        <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          {lead}
        </p>
      ) : null}
    </>
  );
}

/**
 * Splits the headline at the first sentence so the promise can sit in the muted
 * tone. The rendered text stays identical to the source copy.
 */
function HeroTitle({ text }: { text: string }) {
  const split = text.indexOf('. ');
  if (split === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, split + 1)}{' '}
      <span className="block text-agentos-muted">{text.slice(split + 2)}</span>
    </>
  );
}

function Hero({ lang }: { lang: SolutionsLang }) {
  const { hero } = solutionsCopy(lang);

  return (
    <section className="border-b border-agentos-line" aria-labelledby="solutions-hero-title">
      <div className="mx-auto max-w-[1100px] px-5 pb-14 pt-16 sm:px-8 sm:pb-16 sm:pt-20">
        <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
          <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
          {hero.badge}
        </span>

        <h1
          id="solutions-hero-title"
          className="mt-7 max-w-[900px] text-[38px] font-semibold leading-[1.05] tracking-[-1.6px] text-agentos-ink sm:text-[50px] xl:text-[56px]"
        >
          <HeroTitle text={hero.title} />
        </h1>

        <p className="mt-6 max-w-[640px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          {hero.subtext}
        </p>

        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <a
            href={hero.ctaHref}
            target="_blank"
            rel="noopener noreferrer"
            data-cta="solutions-hero-primary"
            className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {hero.ctaPrimary}
          </a>
          <Link
            href={hero.demoHref}
            data-cta="solutions-hero-demo"
            className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {hero.ctaSecondary}
          </Link>
        </div>

        <p className="mt-3 text-[12.5px] text-agentos-subtle">{hero.note}</p>

        <div className="mt-12 sm:mt-14">
          <HeroMockup mockup={hero.mockup} />
        </div>
      </div>
    </section>
  );
}

/** Three levels: the only block that lets a visitor self-select without a call. */
function Ladder({ lang }: { lang: SolutionsLang }) {
  const { ladder } = solutionsCopy(lang);

  return (
    <section
      id="pricing"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="solutions-ladder-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <SectionHeading id="solutions-ladder-title" label={ladder.label} title={ladder.title} lead={ladder.lead} />
        <PricingLadder lang={lang} onHub className="mt-10" />
      </div>
    </section>
  );
}

/** Core SMB offer: the $1,000 block. Amounts come from data/site.json. */
function Offer({ lang }: { lang: SolutionsLang }) {
  const { offer } = solutionsCopy(lang);
  const { setup_price_usd, monthly_price_usd } = site.system_offer;

  return (
    <section
      id="offer"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="solutions-offer-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="solutions-offer-title" label={offer.label} title={offer.title} lead={offer.lead} />

        <div className="mt-10 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-2 lg:gap-0">
            <div>
              <p className="text-[44px] font-semibold leading-none tracking-[-2px] text-agentos-ink sm:text-[52px]">
                {usd(setup_price_usd)}
              </p>
              <p className="mt-1 text-[13px] text-agentos-subtle">({offer.priceNote})</p>
              <p className="mt-4 max-w-[360px] text-[14.5px] leading-[1.6] text-agentos-ink">
                {offer.priceLabel}
              </p>
            </div>

            <div className="border-t border-agentos-line pt-8 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              <p className="text-[30px] font-semibold leading-none tracking-[-1px] text-agentos-ink">
                + {usd(monthly_price_usd)}
                <span className="ml-1 text-[15px] font-normal tracking-normal text-agentos-muted">
                  / {offer.monthlyNote}
                </span>
              </p>
              <p className="mt-4 max-w-[320px] text-[14.5px] leading-[1.6] text-agentos-muted">
                {offer.monthlyLabel}
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-5 border-t border-agentos-line pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex max-w-[520px] items-start gap-2.5 text-[13px] leading-[1.6] text-agentos-muted">
              <ShieldCheck
                size={16}
                strokeWidth={1.7}
                className="mt-0.5 shrink-0 text-agentos-upText"
                aria-hidden="true"
              />
              {offer.guarantee}
            </p>

            <a
              href={offer.ctaHref}
              target="_blank"
              rel="noopener noreferrer"
              data-cta="solutions-offer-primary"
              className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {offer.cta}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Includes({ lang }: { lang: SolutionsLang }) {
  const { includes } = solutionsCopy(lang);

  return (
    <section className="border-b border-agentos-line" aria-labelledby="solutions-includes-title">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="solutions-includes-title"
          label={includes.label}
          title={includes.title}
          lead={includes.lead}
        />

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {includes.cards.map((card, index) => {
            const Icon = INCLUDES_ICONS[index] ?? Layers;
            return (
              <article
                key={card.title}
                className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5"
              >
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                  aria-hidden="true"
                >
                  <Icon size={16} strokeWidth={1.6} />
                </span>
                <h3 className="mt-4 text-[15.5px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {card.title}
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] text-agentos-muted">{card.desc}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Process({ lang }: { lang: SolutionsLang }) {
  const { process } = solutionsCopy(lang);

  return (
    <section
      id="process"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="solutions-process-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="solutions-process-title"
          label={process.label}
          title={process.title}
          lead={process.lead}
        />

        <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {process.steps.map((step) => (
            <li key={step.num} className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-mono text-[11px] tracking-[0.08em] text-agentos-faint">
                  {step.num}
                </span>
                <span className="text-[11px] text-agentos-subtle">{step.term}</span>
              </div>
              <h3 className="mt-3 text-[16px] font-semibold tracking-[-0.3px] text-agentos-ink">
                {step.title}
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-agentos-muted">{step.desc}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * One upsell renderer for both levels: same anatomy, different weight. The rank
 * is metadata (`mid` / `enterprise`), not styling, so the two blocks stay in
 * sync when either copy changes.
 */
function Upsell({
  lang,
  kind,
}: {
  lang: SolutionsLang;
  kind: 'agentOs' | 'enterprise';
}) {
  const copy = solutionsCopy(lang)[kind];
  const isEnterprise = kind === 'enterprise';

  return (
    <section
      id={isEnterprise ? 'enterprise' : 'agent-os'}
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby={`solutions-${isEnterprise ? 'enterprise' : 'agent-os'}-title`}
    >
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div
          className={
            isEnterprise
              ? 'grid gap-8 rounded-agentos border border-agentos-ink bg-agentos-card p-6 sm:p-10 lg:grid-cols-[1.1fr_1fr]'
              : 'grid gap-8 rounded-agentos border border-agentos-line bg-agentos-soft p-6 sm:p-10 lg:grid-cols-[1.1fr_1fr]'
          }
        >
          <div>
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
              / {copy.label}
            </p>
            <h2
              id={`solutions-${isEnterprise ? 'enterprise' : 'agent-os'}-title`}
              className="mt-4 max-w-[520px] text-[26px] font-semibold leading-[1.14] tracking-[-1px] text-agentos-ink sm:text-[34px]"
            >
              {copy.title}
            </h2>
            <p className="mt-4 max-w-[540px] text-[14.5px] leading-[1.65] text-agentos-muted">
              {copy.lead}
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <span className="inline-flex h-11 w-fit items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-[14px] font-semibold tabular-nums text-agentos-ink">
                {copy.price}
              </span>
              <Link
                href={copy.href}
                className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.cta}
                <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <ul className="grid gap-2.5 self-center">
            {copy.features.map((feature) => (
              <li
                key={feature}
                className="flex gap-2.5 rounded-control border border-agentos-line bg-agentos-card px-4 py-3 text-[13.5px] leading-[1.5] text-agentos-muted"
              >
                <Check
                  size={14}
                  strokeWidth={2}
                  className="mt-1 shrink-0 text-agentos-ink"
                  aria-hidden="true"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Demos({ lang }: { lang: SolutionsLang }) {
  const { demos } = solutionsCopy(lang);

  return (
    <section
      id="demo"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="solutions-demos-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="solutions-demos-title"
          label={demos.label}
          title={demos.title}
          lead={demos.lead}
        />

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {demos.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col justify-between gap-6 rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <div>
                <h3 className="text-[15.5px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {item.name}
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] text-agentos-muted">{item.note}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-agentos-ink">
                {item.cta}
                <ArrowRight
                  size={13}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function Proof({ lang }: { lang: SolutionsLang }) {
  const { proof } = solutionsCopy(lang);

  return (
    <section
      id="work"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="solutions-proof-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="solutions-proof-title" label={proof.label} title={proof.title} lead={proof.lead} />

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {proof.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col justify-between gap-6 rounded-agentos border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <div>
                <h3 className="text-[15.5px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] text-agentos-muted">{item.desc}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-agentos-ink">
                {item.cta}
                <ArrowRight
                  size={13}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          ))}
        </div>

        <Link
          href={proof.moreHref}
          className="mt-8 inline-flex items-center gap-1.5 whitespace-nowrap text-[13.5px] font-medium text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-muted"
        >
          {proof.moreLabel}
          <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

function Faq({ lang }: { lang: SolutionsLang }) {
  const { faq } = solutionsCopy(lang);

  return (
    <section
      id="faq"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="solutions-faq-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="solutions-faq-title" label={faq.label} title={faq.title} />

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

/**
 * Final CTA plus the lead form.
 *
 * The form renders on the RU page only: ContactForm is a Russian-language client
 * component (field labels, validation messages, budget options), and dropping it
 * onto /en/for-small-business would put Russian text inside an English funnel. English
 * visitors get Telegram and the location-agnostic /en/contact page instead.
 */
function FinalCta({ lang }: { lang: SolutionsLang }) {
  const { finalCta, form } = solutionsCopy(lang);
  const isRu = lang === 'ru';

  return (
    <section id="request" className="scroll-mt-20" aria-labelledby="solutions-final-cta-title">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-6 rounded-agentos bg-agentos-ink px-6 py-10 text-agentos-inverseInk sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <div>
            <h2
              id="solutions-final-cta-title"
              className="max-w-[520px] text-[24px] font-semibold leading-[1.15] tracking-[-0.8px] sm:text-[30px]"
            >
              {finalCta.title}
            </h2>
            <p className="mt-2 max-w-[520px] text-[14px] leading-[1.6] text-agentos-inverseMuted">
              {finalCta.lead}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <a
              href={finalCta.ctaHref}
              target="_blank"
              rel="noopener noreferrer"
              data-cta="solutions-final-primary"
              className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-bg px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-inverseInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-ink"
            >
              {finalCta.cta}
            </a>
            {isRu ? null : (
              <Link
                href="/en/contact?segment=smb"
                className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control border border-agentos-inverseMuted px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-inverseInk/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-inverseInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-ink"
              >
                Contact
              </Link>
            )}
          </div>
        </div>

        {isRu ? (
          <div className="mt-12 grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <div>
              <h2 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.7px] text-agentos-ink">
                {form.title}
              </h2>
              <p className="mt-3 max-w-[380px] text-[14px] leading-[1.65] text-agentos-muted">
                {form.lead}
              </p>
            </div>
            <ContactForm source="solutions" />
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default function SolutionsLanding({ lang }: { lang: SolutionsLang }) {
  return (
    <>
      <Hero lang={lang} />
      <Ladder lang={lang} />
      <Offer lang={lang} />
      <Includes lang={lang} />
      <FreemiumBlock lang={lang} />
      <Process lang={lang} />
      <Upsell lang={lang} kind="agentOs" />
      <Upsell lang={lang} kind="enterprise" />
      <Demos lang={lang} />
      <Proof lang={lang} />
      <Faq lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}
