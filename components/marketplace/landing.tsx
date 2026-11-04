import { ArrowRight, ArrowUpRight, Check, LifeBuoy, Search, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import WaitlistForm from '@/components/marketplace/waitlist-form';
import { marketplaceCopy, type AgentIcon, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * Agent Marketplace smoke-test landing (RU and EN share this component).
 *
 * The page sells a catalog that does not exist yet: three placeholder agents and
 * a waitlist form. It is intentionally noindex (see app/marketplace/page.tsx),
 * lives on agentos tokens in both themes, and has no client-side JavaScript
 * except the email form. Hooks: #agents (catalog) and #waitlist (form) are used
 * by the hero actions.
 *
 * Buttons come from the dictionary, so `scripts/check-button-labels.mjs` does not
 * see them — the two-word limit is checked by hand when editing copy.ts.
 */

const ICONS: Record<AgentIcon, LucideIcon> = {
  sales: TrendingUp,
  hr: Users,
  support: LifeBuoy,
};

const eyebrow = 'text-[11px] uppercase tracking-[0.1em] text-agentos-faint';
const heading =
  'text-[28px] font-semibold leading-[1.12] tracking-[-1.2px] text-agentos-ink sm:text-[38px]';
const lead = 'text-[15px] leading-[1.65] text-agentos-muted';

export default function MarketplaceLanding({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);

  return (
    <>
      {/* 1. ГЕРОЙ: позиционирование + макет каталога. */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
              {copy.hero.badge}
            </span>

            <h1 className="mt-7 text-balance text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[56px]">
              {copy.hero.title}{' '}
              <span className="block text-agentos-muted">{copy.hero.titleMuted}</span>
            </h1>

            <p className="mt-6 max-w-[540px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {copy.hero.subtext}
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href="#waitlist"
                className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.hero.primary}
                <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
              </a>
              <a
                href="#agents"
                className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.hero.secondary}
              </a>
            </div>

            <p className="mt-6 text-[12px] leading-[1.55] text-agentos-subtle">{copy.hero.note}</p>
          </div>

          {/* Макет каталога, а не иллюстрация: видно, что именно откроется. */}
          <div className="rounded-[12px] border border-agentos-line bg-agentos-card">
            <div className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4">
              <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">
                {copy.hero.mock.label}
              </span>
              <span className="rounded-[4px] border border-agentos-line bg-agentos-bg px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-muted">
                {copy.hero.mock.status}
              </span>
            </div>

            <div className="border-b border-agentos-line px-4 py-3">
              <div className="flex h-9 items-center gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3 text-[12px] text-agentos-faint">
                <Search size={13} strokeWidth={1.8} aria-hidden="true" />
                {copy.hero.mock.search}
              </div>
            </div>

            <ul className="divide-y divide-agentos-line">
              {copy.agents.cards.map((card) => {
                const Icon = ICONS[card.icon];
                return (
                  <li key={card.name} className="flex items-center gap-3 px-5 py-4">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-bg text-agentos-ink">
                      <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium tracking-[-0.2px] text-agentos-ink">
                        {card.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-agentos-muted">{card.category}</span>
                    </span>
                    <span className="whitespace-nowrap rounded-[4px] border border-agentos-line px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-agentos-subtle">
                      {card.status}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center justify-between gap-3 border-t border-agentos-line px-5 py-4">
              <span className="text-[11px] text-agentos-muted">{copy.hero.mock.footer}</span>
              <ArrowUpRight size={14} strokeWidth={1.6} className="text-agentos-faint" aria-hidden="true" />
            </div>
          </div>
        </div>
      </section>

      {/* 2. КАТАЛОГ: три заглушки агентов. */}
      <section id="agents" className="scroll-mt-24 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className={eyebrow}>{copy.agents.eyebrow}</p>
              <h2 className={`mt-4 ${heading}`}>{copy.agents.title}</h2>
            </div>
            <p className="max-w-[380px] text-[13px] leading-[1.6] text-agentos-muted">{copy.agents.lead}</p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {copy.agents.cards.map((card) => {
              const Icon = ICONS[card.icon];
              return (
                <article
                  key={card.name}
                  className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-6"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-card text-agentos-ink">
                      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className="whitespace-nowrap rounded-[4px] border border-agentos-line bg-agentos-card px-2 py-1 font-mono text-[9px] uppercase tracking-[0.06em] text-agentos-muted">
                      {card.status}
                    </span>
                  </div>

                  <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                    {card.category}
                  </p>
                  <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.5px] text-agentos-ink">
                    {card.name}
                  </h3>
                  <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{card.desc}</p>

                  {/* Действие (список возможностей) прижато к нижнему краю карточки,
                      чтобы карточки с разной длиной описания стояли ровно. */}
                  <div className="mt-auto pt-6">
                    <ul className="space-y-2.5 border-t border-agentos-line pt-5">
                      {card.points.map((point) => (
                        <li key={point} className="flex gap-2.5 text-[13px] leading-[1.55] text-agentos-muted">
                          <Check
                            size={13}
                            strokeWidth={2.2}
                            className="mt-[3px] shrink-0 text-agentos-ink"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. КАК ЭТО РАБОТАЕТ: три шага, без карточек. */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className={eyebrow}>{copy.steps.eyebrow}</p>
              <h2 className={`mt-4 ${heading}`}>{copy.steps.title}</h2>
            </div>
            <p className="max-w-[360px] text-[13px] leading-[1.6] text-agentos-muted">{copy.steps.lead}</p>
          </div>

          <ol className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
            {copy.steps.items.map((step) => (
              <li key={step.num} className="border-t border-agentos-line pt-6">
                <span className="text-[40px] font-semibold leading-none tracking-[-1.8px] tabular-nums text-agentos-faint">
                  {step.num}
                </span>
                <h3 className="mt-5 text-[18px] font-semibold leading-[1.25] tracking-[-0.4px] text-agentos-ink">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.6] text-agentos-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4. WAITLIST: единственная форма страницы. */}
      <section id="waitlist" className="scroll-mt-24 bg-agentos-card">
        <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-14">
          <div>
            <p className={eyebrow}>{copy.waitlist.eyebrow}</p>
            <h2 className={`mt-4 ${heading}`}>{copy.waitlist.title}</h2>
            <p className="mt-4 max-w-[460px] text-[15px] leading-[1.65] text-agentos-muted">
              {copy.waitlist.lead}
            </p>

            <ul className="mt-8 space-y-3 border-t border-agentos-line pt-6">
              {copy.waitlist.points.map((point) => (
                <li key={point} className="flex gap-2.5 text-[14px] leading-[1.55] text-agentos-muted">
                  <Check
                    size={14}
                    strokeWidth={2.2}
                    className="mt-[3px] shrink-0 text-agentos-ink"
                    aria-hidden="true"
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>

            <p className="mt-6 max-w-[420px] text-[12px] leading-[1.55] text-agentos-subtle">
              {copy.waitlist.note}
            </p>
          </div>

          <div className="rounded-[12px] border border-agentos-line bg-agentos-bg p-6 sm:p-8">
            <WaitlistForm lang={lang} />
          </div>
        </div>
      </section>
    </>
  );
}
