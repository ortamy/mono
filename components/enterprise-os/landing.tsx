import { ArrowUpRight, LifeBuoy, Network, ShieldCheck } from 'lucide-react';

import { SectionHeading } from '@/components/enterprise/ui';

import { enterpriseOsCopy, type EnterpriseOsLang, type EnterpriseOsPillarIcon } from './copy';
import EnterpriseVisual from './enterprise-visual';

/**
 * Enterprise OS landing body: hero → three pillars → final CTA.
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
 * dark scope, exactly like the Agent OS console. The pillar cards are a single
 * 1px grid (gap-px over a line-coloured background) instead of shadowed boxes,
 * which is what keeps it reading as one surface rather than three tiles.
 */
const PILLAR_ICONS = {
  network: Network,
  shield: ShieldCheck,
  sla: LifeBuoy,
} as const;

/**
 * CTA shared by hero and final block: dark pill on the light page. Geometry and
 * paint are inline so the label stays `whitespace-nowrap` (docs/ui/RULES.md §1)
 * and the two CTAs cannot diverge.
 */
const CTA_CLASS =
  'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverse px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const PROOF_CLASS =
  'inline-flex items-center rounded-[4px] border border-agentos-line px-2.5 py-1 text-[11px] font-medium text-agentos-muted';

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

      <section className="border-b border-agentos-line">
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
