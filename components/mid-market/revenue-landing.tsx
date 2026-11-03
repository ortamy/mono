import {
  ArrowUpRight,
  CalendarCheck,
  Check,
  Clock,
  Inbox,
  Send,
  Timer,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';

import {
  revenueCopy,
  type RevenueIcon,
  type RevenueLang,
  type RevenueVisual as RevenueVisualData,
  type RevenueVisualLead,
} from './revenue-copy';

/**
 * Revenue Engine landing body for /mid-market/growth-ai-team (RU) and
 * /en/mid-market/growth-ai-team (EN).
 *
 * One component serves the pair, so the two routes cannot drift in structure —
 * only the dictionary changes. Page chrome (header, main landmark, footer) is
 * owned by the route, which renders the shared `SiteHeader` / `SiteFooter`, the
 * same chrome as every other landing.
 *
 * Order: promise + pipeline mockup → problem (three costs) → solution (three
 * steps) → pricing (pilot $5,000 / implementation from $15,000) → final CTA.
 * The commercial shape mirrors /agent-os (components/agent-os/engagements.tsx):
 * the pilot is the recommended purchase and is featured, the full
 * implementation is the scale-up.
 *
 * Design follows /enterprise-os: numbered section headings, hairline rules,
 * `agentos-*` tokens only, and a single 1px grid (gap-px over a line-coloured
 * background) instead of three shadowed boxes. The page never sets
 * `data-theme`, so it follows the site theme switch; only the hero mockup pins
 * its own dark scope, exactly like the Agent OS console.
 *
 * D2 (2026-11-04): the mockup syncs the meeting to "CRM" — not to a named
 * third-party product. The only CRM integrations the offer actually claims are
 * Bitrix and Altegio (data/offers.ts), so a brand logo here would promise an
 * integration the product does not list.
 */

const ICONS: Record<RevenueIcon, LucideIcon> = {
  clock: Clock,
  timer: Timer,
  wallet: Wallet,
  inbox: Inbox,
  send: Send,
  calendar: CalendarCheck,
};

/**
 * CTA geometry shared by hero, pricing and the final block. Inline so the
 * label stays `whitespace-nowrap` (docs/ui/RULES.md §1) and every CTA on the
 * page cannot diverge. The primary is the dark pill on the light page; the
 * secondary is the quiet bordered twin used for the scale-up plan.
 */
const PRIMARY_CTA =
  'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverse px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const SECONDARY_CTA =
  'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-[13px] font-medium text-agentos-ink transition-colors hover:border-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const PROOF_CLASS =
  'inline-flex items-center rounded-[4px] border border-agentos-line px-2.5 py-1 text-[11px] font-medium text-agentos-muted';

/** Section header: mono index + label, hairline, tight H2 and an optional lead. */
function SectionHeading({
  id,
  index,
  label,
  title,
  lead,
}: {
  id: string;
  index: string;
  label: string;
  title: string;
  lead: string;
}) {
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="font-mono text-[10px] tracking-[0.1em] text-agentos-subtle">{index}</span>
        <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {label}
        </span>
      </div>
      <h2
        id={id}
        className="mt-5 max-w-[820px] text-balance text-[30px] font-semibold leading-[1.08] tracking-[-1.5px] text-agentos-ink sm:text-[42px] sm:tracking-[-1.9px]"
      >
        {title}
      </h2>
      <p className="mt-5 max-w-[620px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
        {lead}
      </p>
    </>
  );
}

/** One lead row inside the mockup. Illustrative data, never client telemetry. */
function LeadCard({ lead, booked = false }: { lead: RevenueVisualLead; booked?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-[6px] border bg-agentos-bg p-1.5',
        booked ? 'border-agentos-upLine' : 'border-agentos-line',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-medium leading-tight text-agentos-ink">{lead.name}</p>
          <p className="truncate text-[8px] leading-tight text-agentos-subtle">{lead.company}</p>
        </div>
        {booked ? (
          <span
            className="flex h-4 w-4 flex-none items-center justify-center rounded-[3px] border border-agentos-upLine text-agentos-up"
            aria-hidden="true"
          >
            <Check size={9} strokeWidth={2.6} />
          </span>
        ) : (
          <span className="flex-none rounded-[3px] border border-agentos-line px-1 font-mono text-[8px] tabular-nums text-agentos-muted">
            {lead.score}
          </span>
        )}
      </div>
      <p className="mt-1 truncate text-[8px] leading-tight text-agentos-muted">{lead.tag}</p>
    </div>
  );
}

/**
 * Hero visual: the sales pipeline as an always-dark product screenshot.
 *
 * Leads sit in two columns — «Квалифицирован ИИ» on the left and «Встреча
 * назначена» on the right — with the "meeting synced to CRM" toast underneath.
 * The whole frame is one labelled `role="img"`: every node inside is decor. It
 * is a server component by design — nothing needs client state, so the page
 * ships no extra JS for the screenshot, matching enterprise-visual.tsx.
 */
function RevenueVisual({ visual }: { visual: RevenueVisualData }) {
  const [qualified, booked] = visual.columns;
  const [first, second, third] = visual.leads;

  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[28px] bg-[radial-gradient(circle_at_30%_0%,var(--agentos-neon-violet-soft),transparent_58%),radial-gradient(circle_at_82%_100%,var(--agentos-neon-cyan-soft),transparent_58%)] blur-2xl sm:-inset-8"
      />

      <div
        role="img"
        aria-label={visual.sr}
        data-theme="dark"
        className="agentos-dark-scope agent-os-mockup relative overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-bg text-agentos-ink shadow-2xl"
      >
        {/* Window chrome */}
        <div className="flex h-10 items-center justify-between gap-3 border-b border-agentos-line px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-1.5 w-1.5 flex-none rounded-full bg-agentos-neon-violet"
              aria-hidden="true"
            />
            <span className="truncate text-[11px] font-semibold tracking-[-0.3px] text-agentos-ink">
              {visual.product}
            </span>
            <span className="hidden rounded-control border border-agentos-line px-1.5 py-0.5 text-[8px] uppercase tracking-[0.14em] text-agentos-muted sm:inline">
              {visual.plane}
            </span>
          </div>
          <div className="flex flex-none items-center gap-1.5 text-[8px] uppercase tracking-[0.14em] text-agentos-muted">
            <span
              className="h-1 w-1 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse"
              aria-hidden="true"
            />
            {visual.live}
            <span className="hidden tabular-nums text-agentos-subtle sm:inline">{visual.time}</span>
          </div>
        </div>

        <div className="grid gap-2 p-2 sm:p-3">
          <div className="grid grid-cols-2 gap-2">
            {/* AI Qualified: leads the agent already filtered */}
            <div className="min-w-0 rounded-agentos border border-agentos-line bg-agentos-card p-2">
              <div className="flex items-center justify-between gap-2 text-[8px] uppercase tracking-[0.12em]">
                <span className="flex min-w-0 items-center gap-1.5 text-agentos-muted">
                  <span
                    className="h-1 w-1 flex-none rounded-full bg-agentos-neon-violet"
                    aria-hidden="true"
                  />
                  <span className="truncate">{qualified.title}</span>
                </span>
                <span className="flex-none tabular-nums text-agentos-subtle">{qualified.count}</span>
              </div>

              <div className="mt-2 grid gap-1.5">
                <LeadCard lead={first} />
                <LeadCard lead={second} />
              </div>
            </div>

            {/* Meeting Booked: only the sales-ready handoff */}
            <div className="min-w-0 rounded-agentos border border-agentos-upLine bg-agentos-upSoft p-2">
              <div className="flex items-center justify-between gap-2 text-[8px] uppercase tracking-[0.12em]">
                <span className="flex min-w-0 items-center gap-1.5 text-agentos-up">
                  <span className="h-1 w-1 flex-none rounded-full bg-agentos-up" aria-hidden="true" />
                  <span className="truncate">{booked.title}</span>
                </span>
                <span className="flex-none tabular-nums text-agentos-up">{booked.count}</span>
              </div>

              <div className="mt-2 grid gap-1.5">
                <LeadCard lead={third} booked />
              </div>
            </div>
          </div>

          {/* "New meeting synced" notification */}
          <div className="flex items-start gap-2 rounded-agentos border border-agentos-upLine bg-agentos-upSoft px-2.5 py-2">
            <span
              className="mt-px flex h-4 w-4 flex-none items-center justify-center rounded-[3px] border border-agentos-upLine bg-agentos-bg text-agentos-up"
              aria-hidden="true"
            >
              <CalendarCheck size={9} strokeWidth={2.4} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-medium leading-tight text-agentos-ink">
                {visual.toast.title}
              </p>
              <p className="mt-0.5 truncate text-[8px] uppercase tracking-[0.1em] text-agentos-upText">
                {visual.toast.meta}
              </p>
            </div>
          </div>

          <p className="px-0.5 text-[9px] leading-[1.4] text-agentos-subtle">{visual.caption}</p>
        </div>
      </div>
    </div>
  );
}

export default function RevenueLanding({ lang }: { lang: RevenueLang }) {
  const copy = revenueCopy(lang);

  return (
    <>
      {/* 1. Promise + pipeline mockup */}
      <section aria-labelledby="revenue-hero-title" className="relative border-b border-agentos-line">
        <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-12 lg:py-24">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-[4px] border border-agentos-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                {copy.hero.badge}
              </span>
              <span className="h-px w-8 bg-agentos-line" aria-hidden="true" />
            </div>

            <h1
              id="revenue-hero-title"
              className="mt-7 max-w-[620px] text-balance text-[clamp(32px,4.4vw,50px)] font-semibold leading-[1.03] tracking-[-1.6px] text-agentos-ink"
            >
              {copy.hero.titleLead} <span className="text-agentos-muted">{copy.hero.titleRest}</span>
            </h1>

            <p className="mt-6 max-w-[560px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {copy.hero.subtext}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3">
              <a
                href={copy.hero.cta.href}
                target="_blank"
                rel="noreferrer"
                className={PRIMARY_CTA}
              >
                {copy.hero.cta.label}
                <ArrowUpRight size={15} strokeWidth={1.8} aria-hidden="true" />
              </a>
              <p className="text-[12px] text-agentos-subtle">{copy.hero.note}</p>
            </div>

            <ul className="mt-8 flex flex-wrap gap-2">
              {copy.hero.proof.map((item) => (
                <li key={item} className={PROOF_CLASS}>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0">
            <RevenueVisual visual={copy.visual} />
          </div>
        </div>
      </section>

      {/* 2. Problem: three costs of manual outbound */}
      <section
        id="problem"
        aria-labelledby="revenue-problem-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="revenue-problem-title"
            index={copy.problem.index}
            label={copy.problem.label}
            title={copy.problem.title}
            lead={copy.problem.lead}
          />

          <div className="mt-12 grid gap-px overflow-hidden rounded-[10px] border border-agentos-line bg-agentos-line md:grid-cols-3">
            {copy.problem.cards.map((card) => {
              const Icon = ICONS[card.icon];

              return (
                <article key={card.title} className="bg-agentos-bg p-6 sm:p-8">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-agentos-line text-agentos-ink"
                    aria-hidden="true"
                  >
                    <Icon size={17} strokeWidth={1.5} />
                  </span>
                  <h3 className="mt-6 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                    {card.title}
                  </h3>
                  <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">{card.text}</p>
                  <p className="mt-6 border-t border-agentos-line pt-4 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                    {card.metric}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Solution: capture → outreach → handoff */}
      <section
        id="solution"
        aria-labelledby="revenue-solution-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="revenue-solution-title"
            index={copy.solution.index}
            label={copy.solution.label}
            title={copy.solution.title}
            lead={copy.solution.lead}
          />

          <ol className="mt-12 grid gap-3 lg:grid-cols-3">
            {copy.solution.steps.map((step) => {
              const Icon = ICONS[step.icon];

              return (
                <li
                  key={step.title}
                  className="flex h-full min-w-0 flex-col rounded-[10px] border border-agentos-line bg-agentos-card p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <span
                      className="flex h-9 w-9 flex-none items-center justify-center rounded-[6px] border border-agentos-line bg-agentos-bg text-agentos-ink"
                      aria-hidden="true"
                    >
                      <Icon size={17} strokeWidth={1.7} />
                    </span>
                    <span className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {step.step}
                    </span>
                  </div>

                  <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-[13.5px] leading-[1.6] text-agentos-muted">{step.text}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* 4. Pricing: pilot is the featured purchase */}
      <section
        id="pricing"
        aria-labelledby="revenue-pricing-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="revenue-pricing-title"
            index={copy.pricing.index}
            label={copy.pricing.label}
            title={copy.pricing.title}
            lead={copy.pricing.lead}
          />

          <div className="mt-12 grid gap-3 md:grid-cols-2">
            {copy.pricing.plans.map((plan) => (
              <article
                key={plan.title}
                className={cn(
                  'flex h-full flex-col rounded-[10px] border bg-agentos-bg p-6 sm:p-8',
                  plan.featured ? 'border-agentos-graphite' : 'border-agentos-line',
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                    {plan.title}
                  </h3>
                  <span
                    className={cn(
                      'font-mono text-[9px] uppercase tracking-[0.1em]',
                      plan.featured ? 'text-agentos-ink' : 'text-agentos-subtle',
                    )}
                  >
                    {plan.pricePrefix}
                  </span>
                </div>

                <p className="mt-5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 tabular-nums">
                  <span className="text-[34px] font-semibold leading-none tracking-[-1.2px] text-agentos-ink">
                    {plan.price}
                  </span>
                </p>

                <p className="mt-4 max-w-[320px] text-pretty text-[13.5px] leading-[1.6] text-agentos-muted">
                  {plan.text}
                </p>

                <ul className="mt-6 flex-1 grid gap-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-[13px] text-agentos-muted">
                      <Check
                        size={13}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="mt-0.5 flex-none text-agentos-ink"
                      />
                      <span className="min-w-0">{feature}</span>
                    </li>
                  ))}
                </ul>

                <a
                  href={plan.cta.href}
                  target="_blank"
                  rel="noreferrer"
                  className={cn('mt-8 self-start', plan.featured ? PRIMARY_CTA : SECONDARY_CTA)}
                >
                  {plan.cta.label}
                  <ArrowUpRight size={15} strokeWidth={1.8} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>

          <p className="mt-6 max-w-[620px] text-[12px] leading-[1.6] text-agentos-subtle">
            {copy.pricing.note}
          </p>
        </div>
      </section>

      {/* 5. Final CTA */}
      <section>
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
            {copy.finalCta.eyebrow}
          </p>
          <h2 className="mt-5 max-w-[720px] text-balance text-[30px] font-semibold leading-[1.08] tracking-[-1.2px] text-agentos-ink sm:text-[40px]">
            {copy.finalCta.title}
          </h2>
          <p className="mt-5 max-w-[600px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
            {copy.finalCta.subtext}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a
              href={copy.finalCta.cta.href}
              target="_blank"
              rel="noreferrer"
              className={PRIMARY_CTA}
            >
              {copy.finalCta.cta.label}
              <ArrowUpRight size={15} strokeWidth={1.8} aria-hidden="true" />
            </a>
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
              {copy.finalCta.meta.join(' · ')}
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
