import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Database,
  Download,
  Layers,
  Lock,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { aiAudienceCopy, type AiAudienceLang, type AiAudiencePlan } from '@/data/ai-audience';
import { cn } from '@/lib/utils';

/**
 * Тело страницы /ai-audience и её EN-двойника.
 *
 * Один компонент на два языка: страницы отличаются только словарём и <html lang>.
 * Секции и якоря (#problem, #features, #how, #pricing, #security, #faq) совпадают
 * с SECTION_ANCHORS в lib/header-nav.ts, поэтому контекстные ссылки шапки не
 * могут разойтись с разметкой.
 *
 * Цвета — только agentos-токены, иконки — lucide-react, подписи кнопок не длиннее
 * двух слов. Данные и цены приходят из data/ai-audience.ts, чтобы баланс
 * «бесплатно для SMB / платно для остальных» жил в одном месте.
 */

const FEATURE_ICONS: readonly LucideIcon[] = [Database, Layers, Send, Lock];
const SECURITY_ICONS: readonly LucideIcon[] = [ShieldCheck, Users, Download, Lock];

const PRIMARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[13.5px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const SECONDARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-[13.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

function SectionHead({
  label,
  title,
  lead,
}: {
  label: string;
  title: string;
  lead?: string;
}) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2 className="mt-3 max-w-[760px] text-[28px] font-semibold leading-[1.15] tracking-[-1.2px] text-agentos-ink sm:text-[38px]">
        {title}
      </h2>
      {lead ? (
        <p className="mt-4 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted">{lead}</p>
      ) : null}
    </div>
  );
}

function PricingCard({ plan }: { plan: AiAudiencePlan }) {
  const free = plan.id === 'free';

  return (
    <article
      className={cn(
        'flex flex-col rounded-agentos border bg-agentos-bg p-6',
        free ? 'border-agentos-ink' : 'border-agentos-line',
      )}
    >
      <p className="text-[10.5px] uppercase tracking-[0.1em] text-agentos-faint">{plan.audience}</p>
      <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.4px] text-agentos-ink">{plan.name}</h3>
      <p className="mt-3 whitespace-nowrap text-[20px] font-semibold tabular-nums tracking-[-0.5px] text-agentos-ink">
        {plan.price}
      </p>
      <p className="mt-1 text-[12px] text-agentos-subtle">{plan.priceNote}</p>

      <ul className="mt-5 flex-1 space-y-2.5">
        {plan.features.map((feature) => (
          <li key={feature} className="flex gap-2.5 text-[13.5px] leading-[1.5] text-agentos-muted">
            <Check
              size={14}
              strokeWidth={2}
              className="mt-0.5 shrink-0 text-agentos-ink"
              aria-hidden="true"
            />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        <Link href={plan.href} className={cn('w-full', free ? PRIMARY_CTA : SECONDARY_CTA)}>
          {plan.cta}
          <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export default function AiAudienceLanding({ lang }: { lang: AiAudienceLang }) {
  const copy = aiAudienceCopy(lang);

  return (
    <>
      {/* 1. ГЕРОЙ: продукт, бесплатный вход для SMB и платные планы. */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
          <div>
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{copy.hero.eyebrow}</p>
            <h1 className="mt-4 max-w-[560px] text-[38px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[54px]">
              {copy.hero.title}
            </h1>
            <p className="mt-5 max-w-[560px] text-[16px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {copy.hero.lead}
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href={copy.hero.primaryHref} className={PRIMARY_CTA}>
                {copy.hero.primaryCta}
                <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
              <Link href={copy.hero.secondaryHref} className={SECONDARY_CTA}>
                {copy.hero.secondaryCta}
              </Link>
            </div>

            <p className="mt-4 max-w-[560px] text-[12px] leading-[1.6] text-agentos-subtle">
              {copy.hero.note}
            </p>

            <ul className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {copy.hero.chips.map((chip) => (
                <li
                  key={chip}
                  className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted"
                >
                  <Sparkles size={12} strokeWidth={1.7} aria-hidden="true" />
                  {chip}
                </li>
              ))}
            </ul>
          </div>

          {/* Демо-карточка: показывает форму продукта, но не выдаёт себя за клиента. */}
          <div className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
                {copy.hero.mockup.label}
              </p>
              <span className="rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[10px] text-agentos-subtle">
                AI
              </span>
            </div>

            <div className="mt-5 space-y-4">
              {copy.hero.mockup.segments.map((segment) => (
                <div key={segment.label}>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-[13px] font-medium text-agentos-ink">{segment.label}</span>
                    <span className="font-mono text-[12px] tabular-nums text-agentos-muted">
                      {segment.count}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-agentos-soft" aria-hidden="true">
                    <div
                      className="h-1.5 rounded-full bg-agentos-ink"
                      style={{ width: `${segment.width}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-5 text-[11px] leading-[1.5] text-agentos-subtle">{copy.hero.mockup.note}</p>
          </div>
        </div>
      </section>

      {/* 2. ПРОБЛЕМА */}
      <section id="problem" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.problem.label} title={copy.problem.title} />
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {copy.problem.items.map((item, index) => (
              <li
                key={item}
                className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6"
              >
                <span className="font-mono text-[12px] tabular-nums text-agentos-faint">
                  0{index + 1}
                </span>
                <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{item}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 3. ВОЗМОЖНОСТИ */}
      <section id="features" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.features.label} title={copy.features.title} lead={copy.features.lead} />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {copy.features.items.map((item, index) => {
              const Icon = FEATURE_ICONS[index] ?? Database;

              return (
                <article
                  key={item.title}
                  className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-5"
                >
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                    aria-hidden="true"
                  >
                    <Icon size={18} strokeWidth={1.5} />
                  </span>
                  <h3 className="mt-5 text-[16px] font-semibold tracking-[-0.3px] text-agentos-ink">
                    {item.title}
                  </h3>
                  <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">{item.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. КАК ЭТО РАБОТАЕТ */}
      <section id="how" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.how.label} title={copy.how.title} lead={copy.how.lead} />
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {copy.how.steps.map((step) => (
              <li
                key={step.num}
                className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6"
              >
                <span className="font-mono text-[12px] tabular-nums text-agentos-faint">{step.num}</span>
                <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
                  {step.title}
                </h3>
                <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 5. ТАРИФЫ: Free, Pro за $500 разово и Enterprise по запросу. */}
      <section id="pricing" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.pricing.label} title={copy.pricing.title} lead={copy.pricing.lead} />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {copy.pricing.plans.map((plan) => (
              <PricingCard key={plan.id} plan={plan} />
            ))}
          </div>
          <p className="mt-5 max-w-[720px] text-[12.5px] leading-[1.6] text-agentos-faint">
            {copy.pricing.footnote}
          </p>
        </div>
      </section>

      {/* 6. ДАННЫЕ И ДОСТУП */}
      <section id="security" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.security.label} title={copy.security.title} lead={copy.security.lead} />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2">
            {copy.security.items.map((item, index) => {
              const Icon = SECURITY_ICONS[index] ?? ShieldCheck;

              return (
                <li
                  key={item}
                  className="flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card p-5"
                >
                  <Icon
                    size={17}
                    strokeWidth={1.5}
                    className="mt-0.5 shrink-0 text-agentos-ink"
                    aria-hidden="true"
                  />
                  <span className="text-[13.5px] leading-[1.6] text-agentos-muted">{item}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 7. FAQ */}
      <section id="faq" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[900px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.faq.label} title={copy.faq.title} />
          <div className="mt-8 border-t border-agentos-line">
            {copy.faq.items.map((item) => (
              <details key={item.q} className="group border-b border-agentos-line py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[2px] text-[15px] font-medium text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <Plus
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-agentos-subtle transition-transform duration-200 group-open:rotate-45"
                  />
                </summary>
                <p className="mt-3 max-w-[720px] text-[13.5px] leading-[1.65] text-agentos-muted">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 8. ФИНАЛЬНЫЙ CTA */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-6 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-10 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="max-w-[620px] text-[24px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[30px]">
                {copy.finalCta.title}
              </h2>
              <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">
                {copy.finalCta.lead}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href={copy.finalCta.primaryHref} className={PRIMARY_CTA}>
                {copy.finalCta.primary}
                <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
              <Link href={copy.finalCta.secondaryHref} className={SECONDARY_CTA}>
                {copy.finalCta.secondary}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
