import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, MessageSquare, Send, ShieldCheck, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import EnContactForm from '@/components/en/en-contact-form';
import { FaqJsonLd } from '@/components/seo/json-ld';
import { buildMetadata } from '@/lib/meta';
import { loadJSON } from '@/lib/content';
import { EMAIL } from '@/lib/header-nav';

/**
 * /en/web — английская витрина веб-разработки.
 *
 * Русская /web собрана из data-компонентов (content/web/web_*.json) и целиком
 * русская: калькулятор, кейсы, квиз. Переводить её один в один бессмысленно —
 * западному клиенту нужен не тот же калькулятор в рублях, а понятный оффер в
 * USD. Поэтому здесь самостоятельная страница на тех же токенах agentos, а
 * контент лежит в content/en/web.json (его правит контент-редактор без кода).
 */

interface WebEnContent {
  hero: {
    eyebrow: string;
    h1: [string, string];
    sub: string;
    primary_cta: { label: string; href: string };
    secondary_cta: { label: string; href: string };
  };
  trust: { title: string; text: string }[];
  audience: {
    intro: string;
    ideal: { label: string; min: string }[];
    not_fit: string;
  };
  packages: {
    id: string;
    name: string;
    price: string;
    badge: string;
    for: string;
    includes: string[];
    roi: string;
    term: string;
    cta: string;
  }[];
  addons: { name: string; price: string; note: string }[];
  process: { num: string; title: string; term: string; desc: string }[];
  guarantees: { title: string; text: string }[];
  faq: { q: string; a: string }[];
  cta: {
    eyebrow: string;
    title: string;
    lead: string;
    primary: { label: string; href: string };
    secondary: { label: string; href: string };
  };
}

const content = loadJSON<WebEnContent>('en/web.json');

export const metadata: Metadata = buildMetadata({
  title: 'Websites that bring leads — landing pages from $900',
  description:
    'Turnkey websites on Next.js for clinics, service businesses and e-commerce: structure, design, build, CRM and Telegram integrations, analytics. Fixed quote, no subscription.',
  path: '/en/web',
  languages: { ru: '/web', en: '/en/web', 'x-default': '/web' },
});

const TRUST_ICONS: LucideIcon[] = [ShieldCheck, ShieldCheck, Send];

/** Шапка секции — тот же ритм, что на /en и /en/concierge. */
function SectionHead({ label, title, lead }: { label: string; title: string; lead?: string }) {
  return (
    <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2 className="mt-4 max-w-[760px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
        {title}
      </h2>
      {lead && <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">{lead}</p>}
    </div>
  );
}

export default function EnWebPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* HERO */}
        <section className="relative overflow-hidden border-b border-agentos-line">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-40 h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle_at_center,rgba(10,10,10,0.07),transparent_65%)]"
          />
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20 lg:py-24">
            <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
              <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
              {content.hero.eyebrow}
            </span>

            <h1 className="mt-7 max-w-[820px] text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[58px]">
              {content.hero.h1[0]} <span className="block text-agentos-muted">{content.hero.h1[1]}</span>
            </h1>

            <p className="mt-6 max-w-[560px] text-[16px] leading-[1.6] text-agentos-ink sm:text-[18px]">{content.hero.sub}</p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href={content.hero.primary_cta.href}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                {content.hero.primary_cta.label}
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </a>
              <a
                href={content.hero.secondary_cta.href}
                className="inline-flex h-12 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
              >
                {content.hero.secondary_cta.label}
              </a>
            </div>
          </div>
        </section>

        {/* ДОВЕРИЕ — три обещания, которые отличают студию от конструктора */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1100px] gap-px overflow-hidden px-5 py-12 sm:grid-cols-3 sm:px-8">
            {content.trust.map((item, index) => {
              const Icon = TRUST_ICONS[index] ?? ShieldCheck;
              return (
                <article key={item.title} className="bg-agentos-card px-5 py-6 first:pl-0 sm:px-6">
                  <Icon size={18} strokeWidth={1.5} className="text-agentos-ink" aria-hidden="true" />
                  <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">{item.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{item.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* ДЛЯ КОГО */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <SectionHead label="/ Who it is for" title="When a website actually pays off" lead={content.audience.intro} />
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {content.audience.ideal.map((item) => (
                <div key={item.label} className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
                  <p className="text-[14px] font-semibold text-agentos-ink">{item.label}</p>
                  <p className="mt-2 text-[13px] leading-[1.5] text-agentos-muted">{item.min}</p>
                </div>
              ))}
            </div>
            <p className="mt-6 max-w-[720px] text-[13px] leading-[1.6] text-agentos-faint">{content.audience.not_fit}</p>
          </div>
        </section>

        {/* ПАКЕТЫ */}
        <section id="packages" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <SectionHead
              label="/ Packages"
              title="Fixed scope, fixed price"
              lead="Starting prices below. The exact quote is signed after discovery, so you never pay for someone else's assumptions."
            />

            <div className="mt-12 grid gap-4 lg:grid-cols-3">
              {content.packages.map((plan) => (
                <article
                  key={plan.id}
                  className={`flex flex-col rounded-agentos border bg-agentos-bg p-6 sm:p-7 ${
                    plan.badge ? 'border-agentos-ink' : 'border-agentos-line'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-agentos-ink">{plan.name}</h3>
                    {plan.badge && (
                      <span className="rounded-full bg-agentos-ink px-2.5 py-1 text-[11px] font-medium text-white">
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <p className="mt-6 flex items-baseline gap-1.5">
                    <span className="text-[30px] font-semibold leading-none tracking-[-1.2px] text-agentos-ink tabular-nums">
                      {plan.price}
                    </span>
                    <span className="text-[13px] text-agentos-faint">/ {plan.term}</span>
                  </p>
                  <p className="mt-3 text-[13px] leading-[1.6] text-agentos-muted">{plan.for}</p>

                  <ul className="mt-6 flex-1 space-y-2.5">
                    {plan.includes.map((item) => (
                      <li key={item} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                        <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <p className="mt-5 border-t border-agentos-line pt-4 text-[12px] leading-[1.55] text-agentos-faint">
                    {plan.roi}
                  </p>

                  <a
                    href="#contact"
                    className={`mt-6 inline-flex h-11 items-center justify-center rounded-control px-5 text-[14px] font-medium transition-colors ${
                      plan.badge
                        ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
                        : 'border border-agentos-line text-agentos-ink hover:bg-agentos-soft'
                    }`}
                  >
                    {plan.cta}
                  </a>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ДОПЫ */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <SectionHead label="/ Add-ons" title="Optional, priced separately" />
            <ul className="mt-10 divide-y divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
              {content.addons.map((item) => (
                <li key={item.name} className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                  <span className="text-[14px] font-medium text-agentos-ink">{item.name}</span>
                  <span className="text-[13px] leading-[1.5] text-agentos-muted sm:flex-1">{item.note}</span>
                  <span className="whitespace-nowrap text-[13px] font-medium tabular-nums text-agentos-ink">{item.price}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ПРОЦЕСС */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <SectionHead label="/ Process" title="Five steps from call to launch" />
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {content.process.map((step) => (
                <li key={step.num} className="rounded-agentos border border-agentos-line bg-agentos-bg p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium tabular-nums text-agentos-faint">{step.num}</span>
                    <span className="text-[11px] text-agentos-faint">{step.term}</span>
                  </div>
                  <h3 className="mt-4 text-[15px] font-semibold text-agentos-ink">{step.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">{step.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ГАРАНТИИ */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <SectionHead label="/ Guarantees" title="What we put in writing" />
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {content.guarantees.map((item) => (
                <div key={item.title} className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
                  <h3 className="text-[15px] font-semibold text-agentos-ink">{item.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <FaqJsonLd items={content.faq} id="mono-faq-jsonld-en" />
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <SectionHead label="/ FAQ" title="Questions clients ask first" />
            <div className="mt-10 max-w-[820px] space-y-3">
              {content.faq.map((item) => (
                <details key={item.q} className="group rounded-agentos border border-agentos-line bg-agentos-bg px-5 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-agentos-ink [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <span className="text-agentos-faint transition-transform group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ЗАЯВКА */}
        <section id="contact" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Request</p>
              <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
                {content.cta.title}
              </h2>
              <p className="mt-5 max-w-[440px] text-[15px] leading-[1.65] text-agentos-muted">{content.cta.lead}</p>

              <div className="mt-7 flex flex-col gap-3">
                <a
                  href="https://t.me/mono_supporty"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  <Send size={15} strokeWidth={1.5} aria-hidden="true" />
                  Telegram
                </a>
                <a
                  href={`mailto:${EMAIL}`}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  <MessageSquare size={15} strokeWidth={1.5} aria-hidden="true" />
                  {EMAIL}
                </a>
              </div>

              <div className="mt-8 grid gap-2 text-[13px] text-agentos-muted">
                <Link href="/en/pricing" className="inline-flex items-center gap-1.5 underline underline-offset-4 hover:text-agentos-ink">
                  AI concierge pricing
                  <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
                </Link>
                <Link href="/en/concierge" className="inline-flex items-center gap-1.5 underline underline-offset-4 hover:text-agentos-ink">
                  AI concierge for business
                  <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <EnContactForm source="en_web" />
          </div>
        </section>

        {/* ФИНАЛЬНЫЙ CTA */}
        <section className="border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">{content.cta.eyebrow}</p>
              <h2 className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] sm:text-[42px]">
                {content.cta.title}
                <span className="block text-agentos-inverseMuted">Fixed quote, no subscription</span>
              </h2>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <a
                href={content.cta.primary.href}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition-colors hover:opacity-85"
              >
                {content.cta.primary.label}
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </a>
              <Link
                href={content.cta.secondary.href}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-[var(--mono-inverse-line)] px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-[var(--mono-inverse-soft)]"
              >
                {content.cta.secondary.label}
                <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
