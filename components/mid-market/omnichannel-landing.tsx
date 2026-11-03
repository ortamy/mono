import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  Clock,
  Inbox,
  Plug,
  Send,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';

import {
  omnichannelCopy,
  type OmnichannelIcon,
  type OmnichannelLang,
  type OmnichannelTone,
  type OmnichannelVisual as OmnichannelVisualData,
  type OmnichannelMessage,
} from './omnichannel-copy';

/**
 * Omnichannel AI landing body for /mid-market/customer-ai-team (RU) and
 * /en/mid-market/customer-ai-team (EN).
 *
 * One component serves the pair, so the two routes cannot drift in structure —
 * only the dictionary changes. Page chrome (header, main landmark, footer) is
 * owned by the route, which renders the shared `SiteHeader` / `SiteFooter`, the
 * same chrome as every other landing.
 *
 * Order: promise + inbox mockup → problem (three costs) → solution (three
 * steps) → pricing (pilot $5,000 / implementation from $15,000) → final CTA.
 * The layout deliberately mirrors the Revenue Engine landing
 * (`components/mid-market/revenue-landing.tsx`): same numbered section
 * headings, same 1px problem grid, same featured-pilot pricing card, same CTA
 * geometry. Only the hero visual is new — a split-screen inbox and
 * conversation instead of a sales pipeline.
 *
 * Design follows /agent-os and /enterprise-os: numbered section headings,
 * hairline rules, `agentos-*` tokens only, and a single 1px grid (gap-px over a
 * line-coloured background) instead of three shadowed boxes. The page never
 * sets `data-theme`, so it follows the site theme switch; only the hero mockup
 * pins its own dark scope, exactly like the Agent OS console.
 *
 * Channels are rendered as text chips with token-coloured markers, not brand
 * logos: `components/mid-market/**` is not on the HEX allowlist
 * (docs/ui/RULES.md §2.1), and a WhatsApp-green brand mark would both violate
 * the token rule and promise a brand asset the page does not own. The mockup
 * hands the lead to "CRM" / Telegram, matching the offer the pricing section
 * actually sells.
 */

const ICONS: Record<OmnichannelIcon, LucideIcon> = {
  clock: Clock,
  inbox: Inbox,
  wallet: Wallet,
  plug: Plug,
  book: BookOpen,
  send: Send,
};

/** Маркер канала: только токены, брендовых цветов WhatsApp/Telegram нет. */
const CHANNEL_DOT: Record<OmnichannelTone, string> = {
  violet: 'bg-agentos-neon-violet',
  cyan: 'bg-agentos-neon-cyan',
  up: 'bg-agentos-up',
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

/**
 * Одно сообщение в диалоге мокапа. Ответы агента подсвечены up-токенами и
 * несут чип скорости: так «отвечает сразу» читается без легенды.
 */
function MessageBubble({ message }: { message: OmnichannelMessage }) {
  const isAi = message.from === 'ai';

  return (
    <div className={cn('flex', isAi ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'min-w-0 max-w-[94%] rounded-[6px] border px-1.5 py-1',
          isAi
            ? 'border-agentos-upLine bg-agentos-upSoft text-agentos-ink'
            : 'border-agentos-line bg-agentos-bg text-agentos-ink',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[7px] uppercase tracking-[0.1em] text-agentos-muted">
            {message.channel}
          </span>
          <span className="flex-none tabular-nums text-[7px] text-agentos-subtle">{message.time}</span>
        </div>
        <p className="mt-0.5 text-[9px] leading-[1.35]">{message.text}</p>
        {message.speed ? (
          <span className="mt-1 inline-flex items-center gap-0.5 rounded-[3px] border border-agentos-upLine bg-agentos-bg px-1 py-0.5 font-mono text-[7px] uppercase tracking-[0.06em] text-agentos-upText">
            <Zap size={7} strokeWidth={2.2} aria-hidden="true" />
            {message.speed}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Hero visual: the omnichannel inbox as an always-dark product screenshot.
 *
 * Split screen — channels on the left (WhatsApp, Telegram, website in one
 * inbox), the active conversation on the right with the AI answering in
 * seconds — and the "lead qualified and handed to the CRM" toast underneath.
 * The whole frame is one labelled `role="img"`: every node inside is decor. It
 * is a server component by design — nothing needs client state, so the page
 * ships no extra JS for the screenshot, matching enterprise-visual.tsx and
 * revenue-landing.tsx.
 */
function OmnichannelVisual({ visual }: { visual: OmnichannelVisualData }) {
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
          <div className="grid gap-1.5 sm:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
            {/* Входящие: все каналы в одном окне */}
            <div className="min-w-0 rounded-agentos border border-agentos-line bg-agentos-card p-1.5">
              <div className="flex items-center justify-between gap-2 px-0.5 text-[8px] uppercase tracking-[0.12em]">
                <span className="min-w-0 truncate text-agentos-muted">{visual.inboxTitle}</span>
                <span className="flex-none tabular-nums text-agentos-subtle">
                  {visual.inboxCount}
                </span>
              </div>

              <div className="mt-1.5 grid grid-cols-3 gap-1 sm:grid-cols-1 sm:gap-1.5">
                {visual.channels.map((channel) => (
                  <div
                    key={channel.name}
                    className="flex min-w-0 items-center gap-1 rounded-[4px] border border-agentos-line bg-agentos-bg px-1.5 py-1 sm:justify-between sm:gap-2 sm:py-1.5"
                  >
                    <span className="flex min-w-0 items-center gap-1">
                      <span
                        className={cn(
                          'h-1 w-1 flex-none rounded-full',
                          CHANNEL_DOT[channel.tone],
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[8px] font-medium text-agentos-ink">
                        {channel.name}
                      </span>
                    </span>
                    <span className="hidden flex-none font-mono text-[8px] tabular-nums text-agentos-muted sm:inline">
                      {channel.meta}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Активный диалог: агент отвечает на сообщения из разных каналов */}
            <div className="min-w-0 rounded-agentos border border-agentos-line bg-agentos-card p-2">
              <div className="flex items-center justify-between gap-2 text-[8px] uppercase tracking-[0.12em]">
                <span className="flex min-w-0 items-center gap-1.5 text-agentos-muted">
                  <span className="h-1 w-1 flex-none rounded-full bg-agentos-up" aria-hidden="true" />
                  <span className="truncate">{visual.threadTitle}</span>
                </span>
                <span className="hidden flex-none text-agentos-subtle sm:inline">
                  {visual.threadMeta}
                </span>
              </div>

              <div className="mt-2 grid gap-1.5">
                {visual.messages.map((message, index) => (
                  <MessageBubble key={index} message={message} />
                ))}
              </div>
            </div>
          </div>

          {/* "Lead qualified and handed to the CRM" notification */}
          <div className="flex items-start gap-2 rounded-agentos border border-agentos-upLine bg-agentos-upSoft px-2.5 py-2">
            <span
              className="mt-px flex h-4 w-4 flex-none items-center justify-center rounded-[3px] border border-agentos-upLine bg-agentos-bg text-agentos-up"
              aria-hidden="true"
            >
              <CheckCheck size={9} strokeWidth={2.4} />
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

export default function OmnichannelLanding({ lang }: { lang: OmnichannelLang }) {
  const copy = omnichannelCopy(lang);

  return (
    <>
      {/* 1. Promise + inbox mockup */}
      <section
        aria-labelledby="omnichannel-hero-title"
        className="relative border-b border-agentos-line"
      >
        <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-12 lg:py-24">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-[4px] border border-agentos-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                {copy.hero.badge}
              </span>
              <span className="h-px w-8 bg-agentos-line" aria-hidden="true" />
            </div>

            <h1
              id="omnichannel-hero-title"
              className="mt-7 max-w-[620px] text-balance text-[clamp(32px,4.4vw,50px)] font-semibold leading-[1.03] tracking-[-1.6px] text-agentos-ink"
            >
              {copy.hero.titleLead} <span className="text-agentos-muted">{copy.hero.titleRest}</span>
            </h1>

            <p className="mt-6 max-w-[560px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {copy.hero.subtext}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3">
              <a href={copy.hero.cta.href} target="_blank" rel="noreferrer" className={PRIMARY_CTA}>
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
            <OmnichannelVisual visual={copy.visual} />
          </div>
        </div>
      </section>

      {/* 2. Problem: three costs of scattered channels */}
      <section
        id="problem"
        aria-labelledby="omnichannel-problem-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="omnichannel-problem-title"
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

      {/* 3. Solution: connect → train → handoff */}
      <section
        id="solution"
        aria-labelledby="omnichannel-solution-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="omnichannel-solution-title"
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
        aria-labelledby="omnichannel-pricing-title"
        className="scroll-mt-24 border-b border-agentos-line"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <SectionHeading
            id="omnichannel-pricing-title"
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
