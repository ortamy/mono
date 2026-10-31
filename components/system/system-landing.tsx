import Link from 'next/link';
import { ArrowRight, BrainCircuit, Link2, Monitor, Send, ShieldCheck, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import site from '@/data/site.json';
import HeroMockup from './hero-mockup';
import SectionHeading from './section-heading';
import { systemCopy, type SystemLang } from './copy';

/**
 * Body of the /system landing: the SMB "System Lead Generation" offer
 * (website + AI concierge + Telegram) that supersedes the old turnkey block.
 *
 * Shared by the RU page at /system and the EN twin at /en/system — only the
 * copy dictionary changes. All four solution cards and both hero CTAs are
 * data, so `check:buttons` cannot see the labels: they are one word on
 * purpose (docs/ui/RULES.md §1).
 */

const SOLUTION_ICONS: readonly LucideIcon[] = [Monitor, BrainCircuit, Send, Link2];

/** `$1,000` — the amount comes from data/site.json, never from the copy. */
function usd(value: number): string {
  return `$${new Intl.NumberFormat('en-US').format(value)}`;
}

/**
 * Splits the headline at the first sentence so the promise can sit in the
 * muted tone. The rendered text stays identical to the source copy.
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

function Hero({ lang }: { lang: SystemLang }) {
  const { hero } = systemCopy(lang);

  return (
    <section className="border-b border-agentos-line" aria-labelledby="system-hero-title">
      <div className="mx-auto max-w-[1100px] px-5 pb-14 pt-16 sm:px-8 sm:pb-16 sm:pt-20">
        <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
          <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
          {hero.badge}
        </span>

        <h1
          id="system-hero-title"
          className="mt-7 max-w-[860px] text-[38px] font-semibold leading-[1.05] tracking-[-1.6px] text-agentos-ink sm:text-[50px] xl:text-[56px]"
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
            data-cta="system-hero-primary"
            className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {hero.ctaPrimary}
          </a>
          <Link
            href={hero.demoHref}
            data-cta="system-hero-demo"
            className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {hero.ctaSecondary}
          </Link>
        </div>

        <p className="mt-3 text-[12.5px] text-agentos-subtle">{hero.note}</p>

        <div className="mt-12">
          <HeroMockup lang={lang} />
        </div>
      </div>
    </section>
  );
}

function Problem({ lang }: { lang: SystemLang }) {
  const { problem } = systemCopy(lang);

  return (
    <section
      id="problem"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="system-problem-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="system-problem-title" label={problem.label} title={problem.title} lead={problem.lead} />

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {problem.items.map((item, index) => (
            <article
              key={item}
              className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6"
            >
              <span className="text-[11px] font-medium tabular-nums text-agentos-faint">
                {String(index + 1).padStart(2, '0')}
              </span>
              <p className="mt-3 text-[14.5px] leading-[1.6] text-agentos-ink">{item}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Solution({ lang }: { lang: SystemLang }) {
  const { solution } = systemCopy(lang);

  return (
    <section
      id="solution"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="system-solution-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="system-solution-title"
          label={solution.label}
          title={solution.title}
          lead={solution.lead}
        />

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {solution.cards.map((card, index) => {
            const Icon = SOLUTION_ICONS[index] ?? Sparkles;

            return (
              <article
                key={card.title}
                className="group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-colors hover:border-agentos-ink sm:p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-agentos-line bg-agentos-soft text-agentos-ink"
                    aria-hidden="true"
                  >
                    <Icon size={18} strokeWidth={1.7} />
                  </span>
                  <span className="text-[12px] font-medium tabular-nums text-agentos-faint">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                </div>

                <h3 className="mt-6 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {card.title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.65] text-agentos-muted">{card.desc}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Demos({ lang }: { lang: SystemLang }) {
  const { demo } = systemCopy(lang);

  return (
    <section
      id="demo"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="system-demo-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="system-demo-title" label={demo.label} title={demo.title} lead={demo.lead} />

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {demo.items.map((item, index) => (
            <Link
              key={item.name}
              href={item.href}
              data-cta={`system-demo-${index + 1}`}
              className="group flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-colors hover:border-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="text-[11px] font-medium tabular-nums text-agentos-faint">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <ArrowRight
                  size={16}
                  strokeWidth={1.8}
                  className="text-agentos-faint transition-colors group-hover:text-agentos-ink"
                  aria-hidden="true"
                />
              </div>

              <h3 className="mt-6 text-[16px] font-semibold leading-snug tracking-[-0.2px] text-agentos-ink">
                {item.name}
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.6] text-agentos-muted">{item.note}</p>

              <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-[12.5px] font-medium text-agentos-ink">
                {item.cta}
                <ArrowRight size={13} strokeWidth={1.8} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function Pricing({ lang }: { lang: SystemLang }) {
  const { pricing } = systemCopy(lang);
  const { setup_price_usd, monthly_price_usd } = site.system_offer;

  return (
    <section
      id="pricing"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="system-pricing-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading
          id="system-pricing-title"
          label={pricing.label}
          title={pricing.title}
          lead={pricing.lead}
        />

        <div className="mt-10 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-2 lg:gap-0">
            <div>
              <p className="text-[44px] font-semibold leading-none tracking-[-2px] text-agentos-ink sm:text-[52px]">
                {usd(setup_price_usd)}
              </p>
              <p className="mt-1 text-[13px] text-agentos-subtle">({pricing.setupNote})</p>
              <p className="mt-4 max-w-[360px] text-[14.5px] leading-[1.6] text-agentos-ink">
                {pricing.setupLabel}
              </p>
            </div>

            <div className="border-t border-agentos-line pt-8 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              <p className="text-[30px] font-semibold leading-none tracking-[-1px] text-agentos-ink">
                + {usd(monthly_price_usd)}
                <span className="ml-1 text-[15px] font-normal tracking-normal text-agentos-muted">
                  / {pricing.monthlyNote}
                </span>
              </p>
              <p className="mt-4 max-w-[320px] text-[14.5px] leading-[1.6] text-agentos-muted">
                {pricing.monthlyLabel}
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
              {pricing.guarantee}
            </p>

            <a
              href={pricing.ctaHref}
              target="_blank"
              rel="noopener noreferrer"
              data-cta="system-pricing-primary"
              className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {pricing.cta}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Faq({ lang }: { lang: SystemLang }) {
  const { faq } = systemCopy(lang);

  return (
    <section
      id="faq"
      className="scroll-mt-20 border-b border-agentos-line"
      aria-labelledby="system-faq-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <SectionHeading id="system-faq-title" label={faq.label} title={faq.title} />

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

function FinalCta({ lang }: { lang: SystemLang }) {
  const { finalCta } = systemCopy(lang);

  return (
    <section className="border-b border-agentos-line" aria-labelledby="system-final-cta-title">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-6 rounded-agentos bg-agentos-ink px-6 py-10 text-agentos-inverseInk sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <div>
            <h2
              id="system-final-cta-title"
              className="max-w-[520px] text-[24px] font-semibold leading-[1.15] tracking-[-0.8px] sm:text-[30px]"
            >
              {finalCta.title}
            </h2>
            <p className="mt-2 max-w-[520px] text-[14px] leading-[1.6] text-agentos-inverseMuted">
              {finalCta.lead}
            </p>
          </div>

          <a
            href={finalCta.ctaHref}
            target="_blank"
            rel="noopener noreferrer"
            data-cta="system-final-primary"
            className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-control bg-agentos-bg px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-inverseInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-ink"
          >
            {finalCta.cta}
          </a>
        </div>
      </div>
    </section>
  );
}

export default function SystemLanding({ lang }: { lang: SystemLang }) {
  return (
    <>
      <Hero lang={lang} />
      <Problem lang={lang} />
      <Solution lang={lang} />
      <Demos lang={lang} />
      <Pricing lang={lang} />
      <Faq lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}
