import {
  ArrowUpRight,
  Check,
  ClipboardCheck,
  LifeBuoy,
  LockKeyhole,
  Minus,
  Network,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';

import { SectionHeading } from '@/components/enterprise/ui';
import { cn } from '@/lib/utils';

import {
  enterpriseOsCopy,
  type EnterpriseOsLang,
  type EnterpriseOsPillarIcon,
  type EnterpriseOsSecurityIcon,
} from './copy';
import EnterpriseVisual from './enterprise-visual';

/**
 * Enterprise OS landing body: hero → trust strip → three pillars → ROI →
 * security & compliance → implementation roadmap → FAQ → final CTA.
 *
 * One component serves /enterprise-os (RU) and /en/enterprise-os (EN), so the
 * pair cannot drift in structure — only the dictionary changes. Page chrome
 * (header, main landmark, footer) is owned by the route, which renders the
 * shared `SiteHeader` and `SiteFooter`, the same chrome as every other page.
 *
 * Design follows the enterprise landing (components/enterprise): numbered
 * section heading, hairline rules, agentos tokens only. The page itself never
 * sets `data-theme`, so it follows the site theme switch; the hero embeds an
 * always-dark board-screen mockup (`enterprise-visual.tsx`) that pins its own
 * dark scope, exactly like the Agent OS console. The pillar, security and
 * roadmap cards are each a single 1px grid (gap-px over a line-coloured
 * background) instead of shadowed boxes, which is what keeps a row reading as
 * one surface rather than a set of tiles.
 *
 * Two claims are deliberately hedged, because the page sells a paid engagement:
 * the trust strip publishes anonymised sector descriptors (never invented
 * client logos), and the ROI block says "modelled" with a footnote — the
 * numbers are an illustrative model, not a measured result. SOC 2 is labelled
 * "in progress" in both the mockup and the compliance card: no checkmark next
 * to a certificate the company does not hold yet.
 */
const PILLAR_ICONS: Record<EnterpriseOsPillarIcon, LucideIcon> = {
  network: Network,
  shield: ShieldCheck,
  sla: LifeBuoy,
};

const SECURITY_ICONS: Record<EnterpriseOsSecurityIcon, LucideIcon> = {
  argus: ShieldAlert,
  soc2: ClipboardCheck,
  retention: LockKeyhole,
};

/**
 * CTA shared by hero and final block: dark pill on the light page. Geometry and
 * paint are inline so the label stays `whitespace-nowrap` (docs/ui/RULES.md §1)
 * and the two CTAs cannot diverge.
 */
const CTA_CLASS =
  'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverse px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const PROOF_CLASS =
  'inline-flex items-center rounded-[4px] border border-agentos-line px-2.5 py-1 text-[11px] font-medium text-agentos-muted';

/** Row icon in the before/after ledger: a dash for the old state, a check for the new one. */
const LEDGER_ICON = 'mt-[3px] flex-none';

export default function EnterpriseOsLanding({ lang }: { lang: EnterpriseOsLang }) {
  const copy = enterpriseOsCopy(lang);

  return (
    <>
      <section aria-labelledby="enterprise-os-hero-title" className="border-b border-agentos-line">
        <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-12 lg:py-24">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-[4px] border border-agentos-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                {copy.hero.badge}
              </span>
              <span className="h-px w-8 bg-agentos-line" aria-hidden="true" />
            </div>

            <h1
              id="enterprise-os-hero-title"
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
                className={CTA_CLASS}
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
            <EnterpriseVisual visual={copy.visual} />
          </div>
        </div>
      </section>

      {/*
        Trust strip: the hero already closes with a hairline, so this band only
        draws the bottom rule — a second border-t would read as a 2px line.
        Anonymised sector descriptors instead of logos: the design system has no
        vendor-logo wall (see components/agentic/trust-bar.tsx), and publishing
        an invented wordmark next to "Trusted by" would be a false client claim.
      */}
      <section aria-label={copy.trustedBy.label} className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-5 sm:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-8">
            <p className="flex-none text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
              {copy.trustedBy.label}
            </p>
            <ul className="flex flex-wrap items-center gap-x-7 gap-y-2">
              {copy.trustedBy.items.map((item) => (
                <li key={item} className="text-[12px] text-agentos-muted">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="enterprise-os-pillars" className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="enterprise-os-pillars"
            index={copy.pillars.index}
            label={copy.pillars.label}
            title={copy.pillars.title}
            lead={copy.pillars.lead}
          />

          <div className="mt-12 grid gap-px overflow-hidden rounded-[10px] border border-agentos-line bg-agentos-line md:grid-cols-3">
            {copy.pillars.cards.map((card) => {
              const Icon = PILLAR_ICONS[card.icon];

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

      {/* ROI: the promise on the left, the before/after ledger on the right. */}
      <section
        id="roi"
        aria-labelledby="enterprise-os-roi-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
            <div className="min-w-0">
              <SectionHeading
                id="enterprise-os-roi-title"
                index={copy.roi.index}
                label={copy.roi.label}
                title={copy.roi.title}
                lead={copy.roi.lead}
              />

              <div className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-agentos-line pt-6">
                <span className="text-[36px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink sm:text-[40px]">
                  {copy.roi.metric}
                </span>
                <span className="text-[12px] text-agentos-subtle">{copy.roi.metricLabel}</span>
              </div>

              <p className="mt-6 max-w-[440px] text-[12px] leading-[1.6] text-agentos-subtle">
                {copy.roi.footnote}
              </p>
            </div>

            <div className="min-w-0">
              <div className="grid gap-px overflow-hidden rounded-[10px] border border-agentos-line bg-agentos-line sm:grid-cols-2">
                {[
                  { label: copy.roi.beforeLabel, meta: copy.roi.beforeMeta, side: 'before' as const },
                  { label: copy.roi.afterLabel, meta: copy.roi.afterMeta, side: 'after' as const },
                ].map((panel) => (
                  <div key={panel.side} className="bg-agentos-bg p-5 sm:p-6">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-ink">
                        {panel.label}
                      </h3>
                      <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-agentos-subtle">
                        {panel.meta}
                      </span>
                    </div>

                    <dl className="mt-5 grid gap-4">
                      {copy.roi.rows.map((row) => (
                        <div key={row.label}>
                          <dt className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                            {row.label}
                          </dt>
                          <dd
                            className={cn(
                              'mt-1 flex items-start gap-1.5 text-[13.5px] font-medium leading-[1.45]',
                              panel.side === 'after' ? 'text-agentos-ink' : 'text-agentos-muted',
                            )}
                          >
                            {panel.side === 'after' ? (
                              <Check
                                size={16}
                                strokeWidth={2}
                                aria-hidden="true"
                                className={cn(LEDGER_ICON, 'text-agentos-ink')}
                              />
                            ) : (
                              <Minus
                                size={16}
                                strokeWidth={2}
                                aria-hidden="true"
                                className={cn(LEDGER_ICON, 'text-agentos-faint')}
                              />
                            )}
                            <span className="min-w-0">{row[panel.side]}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        id="security"
        aria-labelledby="enterprise-os-security-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="enterprise-os-security-title"
            index={copy.security.index}
            label={copy.security.label}
            title={copy.security.title}
            lead={copy.security.lead}
          />

          <div className="mt-12 grid gap-px overflow-hidden rounded-[10px] border border-agentos-line bg-agentos-line md:grid-cols-3">
            {copy.security.cards.map((card) => {
              const Icon = SECURITY_ICONS[card.icon];

              return (
                <article key={card.title} className="flex flex-col bg-agentos-bg p-6 sm:p-8">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-agentos-line text-agentos-ink"
                    aria-hidden="true"
                  >
                    <Icon size={17} strokeWidth={1.5} />
                  </span>
                  <h3 className="mt-6 text-[16px] font-semibold leading-[1.25] tracking-[-0.4px] text-agentos-ink">
                    {card.title}
                  </h3>
                  <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">{card.text}</p>
                  <div className="mt-auto pt-6">
                    <p className="border-t border-agentos-line pt-4 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                      {card.meta}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Roadmap: four cells on one hairline band, left-to-right on desktop. */}
      <section
        id="roadmap"
        aria-labelledby="enterprise-os-roadmap-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="enterprise-os-roadmap-title"
            index={copy.roadmap.index}
            label={copy.roadmap.label}
            title={copy.roadmap.title}
            lead={copy.roadmap.lead}
          />

          <ol className="mt-12 grid gap-px overflow-hidden rounded-[10px] border border-agentos-line bg-agentos-line sm:grid-cols-2 lg:grid-cols-4">
            {copy.roadmap.steps.map((step, position) => (
              <li key={step.title} className="flex flex-col bg-agentos-bg p-6">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-6 w-6 flex-none items-center justify-center rounded-full border border-agentos-line font-mono text-[9px] tabular-nums text-agentos-muted"
                    aria-hidden="true"
                  >
                    {String(position + 1).padStart(2, '0')}
                  </span>
                  <span className="h-px flex-1 bg-agentos-line" aria-hidden="true" />
                </div>

                <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                  {step.when}
                </p>
                <h3 className="mt-2 text-[15px] font-semibold leading-[1.3] tracking-[-0.3px] text-agentos-ink">
                  {step.title}
                </h3>
                <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        id="faq"
        aria-labelledby="enterprise-os-faq-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="enterprise-os-faq-title"
            index={copy.faq.index}
            label={copy.faq.label}
            title={copy.faq.title}
          />

          <div className="mt-10 max-w-[820px] space-y-3">
            {copy.faq.items.map((item, index) => (
              <details
                key={item.q}
                className="group rounded-agentos border border-agentos-line bg-agentos-card px-5 py-4"
                open={index === 0}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[2px] text-[15px] font-semibold text-agentos-ink transition-colors hover:text-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-card [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span
                    className="flex-none text-[18px] font-normal leading-none text-agentos-faint transition-transform group-open:rotate-45"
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

      <section aria-labelledby="enterprise-os-final-title">
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
            {copy.finalCta.eyebrow}
          </p>
          <h2
            id="enterprise-os-final-title"
            className="mt-5 max-w-[720px] text-balance text-[30px] font-semibold leading-[1.08] tracking-[-1.2px] text-agentos-ink sm:text-[40px]"
          >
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
              className={CTA_CLASS}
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
