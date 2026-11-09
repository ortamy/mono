import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, MessageSquare } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import IntelligenceSection from '@/components/pricing/intelligence-section';
import { OsPurchaseCard } from '@/components/pricing/os-purchase-card';
import { OFFER_LADDER } from '@/data/offers';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/pricing — английский двойник /pricing.
 *
 * Структура повторяет русскую страницу: шапка, центрированный заголовок,
 * три уровня бизнеса из OFFER_LADDER.en и блоки «Payment» / «How to subscribe» —
 * оплата счётом, без самостоятельного checkout. Отличия ровно три:
 *  1. Копия берётся из OFFER_LADDER.en, а не из русского каталога: английские
 *     названия уровней нельзя подмешивать в RU-витрину.
 *  2. Все ссылки ведут в /en/* (или в Telegram) — на русские страницы отсюда
 *     попадать нельзя: английского кабинета нет.
 *  3. Добавлен подвал: страница публичная, и на неё ссылаются лендинг и шапка.
 *
 * Так же как на русской странице, цены и состав не дублируются: они приходят из
 * data/offers.ts, поэтому $1,000 / $5,000 / $100,000 не могут разъехаться с
 * /en/for-small-business и с главной. Сверку держит tests/site-header.test.mts.
 */

export const metadata: Metadata = buildMetadata({
  title: 'Pricing and Solutions for Business',
  description:
    'Agent OS — $29/mo: dashboard, 1000 credits and agent purchases. SMB Client Flow — $1,000 setup + $300/mo, Agent OS implementation — from $5,000, Enterprise AI — from $100,000.',
  path: '/en/pricing',
  languages: { ru: '/pricing', en: '/en/pricing', 'x-default': '/pricing' },
});

/** The only channel for an invoice: implementation is set up by hand, not by card. */
const CONTACT_URL = 'https://t.me/mono_supporty';

/** Shared classes for the secondary buttons: same as on the RU pricing page. */
const SECONDARY_LINK =
  'inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function EnPricingPage() {
  const copy = OFFER_LADDER.en;

  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-10 sm:px-8 sm:py-14">
        <Link
          href="/en/for-small-business"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          All solutions
        </Link>

        <div className="mx-auto mt-8 max-w-[640px] text-center">
          <Eyebrow>Pricing</Eyebrow>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-[-1.2px] text-agentos-ink sm:text-[40px]">
            Pricing and Solutions for Business
          </h1>
          <p className="mt-4 text-[15px] leading-[1.65] text-agentos-muted">
            Agent OS connects right away for $29/mo: the dashboard, 1000 credits and
            agent purchases. Below are the implementation tiers for teams that need a
            custom setup; those are invoiced.
          </p>
        </div>

        <Suspense fallback={<div className="mt-10 h-[180px] rounded-agentos border border-agentos-line bg-agentos-card" />}>
          <OsPurchaseCard />
        </Suspense>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {copy.tiers.map((tier) => (
            <Card
              key={tier.id}
              className={
                tier.popular
                  ? 'flex flex-col border-agentos-ink ring-1 ring-agentos-ink/25'
                  : 'flex flex-col border-agentos-line'
              }
            >
              <div className="flex items-start justify-between gap-3 px-5 pt-5">
                <div>
                  <Eyebrow>{tier.target}</Eyebrow>
                  <h2 className="mt-2 text-[18px] font-semibold tracking-[-0.3px] text-agentos-ink">
                    {tier.title}
                  </h2>
                </div>
                {tier.popular ? (
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-agentos-ink px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-ink">
                    {copy.popular}
                  </span>
                ) : null}
              </div>

              <p className="mt-4 px-5 text-[20px] font-semibold leading-tight tracking-[-0.4px] text-agentos-ink">
                {tier.price}
              </p>

              <ul className="mt-4 flex-1 space-y-2 px-5 pb-1">
                {tier.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2 text-[13px] leading-[1.55] text-agentos-graphite"
                  >
                    <Check
                      size={14}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="mt-[3px] shrink-0 text-agentos-up"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 px-5 pb-5">
                <Link
                  href={tier.href}
                  className={
                    tier.popular
                      ? 'flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card'
                      : 'flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card'
                  }
                >
                  {tier.cta}
                  <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
                </Link>
              </div>
            </Card>
          ))}
        </div>

        {/* Footnote from the catalog: without it $5,000 (a pilot) reads as all of Agent OS. */}
        <p className="mt-5 max-w-[760px] text-[12.5px] leading-[1.6] text-agentos-subtle">
          {copy.footnote}
        </p>

        <IntelligenceSection lang="en" />

        {/*
          Payment: the new offers have no self-serve checkout. SMB is a small setup
          fee plus a subscription; Agent OS and Enterprise are invoiced in stages.
          Crypto stays a way to pay an invoice, not a widget-plan purchase.
        */}
        <Card className="mt-10">
          <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div className="max-w-[560px]">
              <Eyebrow>Payment</Eyebrow>
              <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
                Agent OS subscription, invoiced implementation
              </h2>
              <p className="mt-2 text-[13px] leading-[1.65] text-agentos-muted">
                Agent OS is $29/mo, paid on this page by card or crypto. SMB — $1,000
                setup and $300/mo, Agent OS implementation — from $5,000, Enterprise AI —
                from $100,000. Implementation is invoiced to your company: bank transfer
                in USD, card through the bank link, or USDT/USDC.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={CONTACT_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
                Discuss invoice
              </a>
            </div>
          </div>
        </Card>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-[13px]">
          <Link href="/en/for-small-business" className={SECONDARY_LINK}>
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
            All solutions
          </Link>
          <a href={CONTACT_URL} target="_blank" rel="noreferrer" className={SECONDARY_LINK}>
            <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
            Ask a question
          </a>
        </div>

        <Card className="mt-14">
          <div className="max-w-[760px] px-5 py-6 sm:px-7">
            <Eyebrow>How to subscribe</Eyebrow>
            <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
              Request, invoice and launch
            </h2>
            <p className="mt-3 text-[13px] leading-[1.65] text-agentos-muted">
              Message us on Telegram: we agree the level, fix the scope and price, and issue an
              invoice. After payment we start delivery. SMB — a website and an AI concierge that
              sends leads to Telegram. Agent OS — custom agents, CRM integration and the Control
              Plane dashboard. Enterprise AI — a multi-agent network with HITL, security and an
              SLA. Crypto (USDT/USDC) is accepted against the invoice and verified automatically.
            </p>
          </div>
        </Card>

        {/* Cross-link to the studio: product and brand are split, and someone who
            needs a website or a turnkey agent should not have to hunt for it. */}
        <div className="mt-10 flex flex-col gap-3 border-t border-agentos-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] leading-[1.6] text-agentos-muted">
            Need a website, design or a turnkey AI agent? That is the mono. studio.
          </p>
          <Link
            href="/en/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-agentos-ink underline underline-offset-4"
          >
            Go to the studio
            <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
