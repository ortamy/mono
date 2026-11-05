import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Boxes,
  Check,
  Code2,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import FounderBlock from '@/components/marketing/founder-block';
import FeaturedAgents from '@/components/marketplace/featured-agents';
import ProductTiers from '@/components/home/product-tiers';
import { GlassPanel } from '@/components/ui/glass';
import { FaqJsonLd } from '@/components/seo/json-ld';
import Beam from '@/components/ui/motion/beam';
import Reveal from '@/components/ui/motion/reveal';
import SpotlightCard from '@/components/ui/motion/spotlight-card';
import TextShimmer from '@/components/ui/motion/text-shimmer';
import { buildMetadata } from '@/lib/meta';
import { TELEGRAM } from '@/lib/header-nav';
import { loadDataJSON } from '@/lib/content';
import { getAgentCases } from '@/data/agent-cases';
import type { SiteEnConfig } from '@/lib/data-types';

/**
 * /en — английская главная студии mono.
 *
 * Это перевод и пересборка app/page.tsx, а не второй источник правды: тексты
 * лежат в data/site-en.json, кейсы берутся из общего AGENT_CASES через
 * getAgentCases('en'), поэтому карточки не расходятся с /en/ai-agents.
 *
 * Почему отдельный JSON, а не чтение site.json: русский файл описывает старую
 * главную (ai_services, competencies, directions), которой на текущей странице
 * студии уже нет. Свой контракт SiteEnConfig (lib/data-types.ts) не даёт
 * английской странице молча разъехаться с русской при следующей правке.
 */
const site = loadDataJSON<SiteEnConfig>('site-en.json');

const SERVICE_ICONS: Record<SiteEnConfig['services']['items'][number]['id'], LucideIcon> = {
  agents: Bot,
  integrations: Boxes,
  web: Code2,
};

const FEATURE_ICONS: Record<SiteEnConfig['product']['features'][number]['id'], LucideIcon> = {
  answers: MessageSquare,
  leads: Send,
  voice: Mic,
};

export const metadata: Metadata = buildMetadata({
  title: site.meta.title,
  description: site.meta.description,
  path: '/en',
  languages: { ru: '/', en: '/en', 'x-default': '/' },
});

/**
 * Премиальный hover, тот же, что на русской главной: подъём на 2–4 px и мягкая
 * тень из токена ink (в светлой теме тень, в тёмной — гало). `motion-safe:`
 * оставляет при `prefers-reduced-motion` только смену цвета — без прыжка.
 */
const CTA_LIFT = 'transition duration-200 motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-lift';
const CARD_LIFT = 'transition duration-200 motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-lift';

/** Шапка секции: тот же ритм, что на русской главной. */
function SectionHead({ id, label, title, lead }: { id?: string; label: string; title: string; lead?: string }) {
  return (
    <>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2
        id={id}
        className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
      >
        {title}
      </h2>
      {lead && <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">{lead}</p>}
    </>
  );
}

export default function EnHomePage() {
  // Пять первых кейсов — те же, что на русской главной; подписи английские.
  const cases = getAgentCases('en').slice(0, 5);

  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* HERO — студийное позиционирование. Стекло и дисперсия — тот же
            материал, что на /: один стеклянный слой, без цветного текста. */}
        <section className="relative overflow-hidden border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:py-24">
            <div>
              <Reveal>
                <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
                  <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
                  {site.hero.eyebrow}
                </span>
              </Reveal>

              <Reveal delay={0.07} className="mt-7">
                <h1 className="text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[56px]">
                  {site.hero.title_a} <TextShimmer>{site.hero.title_b}</TextShimmer>
                </h1>
              </Reveal>

              <Reveal delay={0.14} className="mt-6">
                <p className="max-w-[560px] text-[16px] leading-[1.6] text-agentos-ink sm:text-[18px]">
                  {site.hero.lead}
                </p>
              </Reveal>

              <Reveal delay={0.21} className="mt-9 flex flex-col gap-3 sm:flex-row">
                <a
                  href={TELEGRAM}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white hover:bg-agentos-graphite ${CTA_LIFT}`}
                >
                  {site.hero.primary_cta.label}
                  <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </a>
                <Link
                  href={site.hero.secondary_cta.href}
                  className={`inline-flex h-12 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink hover:bg-agentos-soft ${CTA_LIFT}`}
                >
                  {site.hero.secondary_cta.label}
                </Link>
              </Reveal>

              <Reveal delay={0.28} className="mt-9">
                <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-agentos-muted">
                  {site.hero.bullets.map((item) => (
                    <li key={item} className="inline-flex items-center gap-1.5">
                      <Check size={13} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            <Reveal delay={0.12}>
              <GlassPanel className="overflow-hidden rounded-agentos">
                <div className="flex items-center justify-between border-b border-agentos-line px-5 py-4">
                  <span className="text-[12px] uppercase tracking-[0.1em] text-agentos-faint">
                    {site.process.label}
                  </span>
                  <span className="rounded-control bg-agentos-ink px-2 py-1 text-[10px] font-medium text-white">
                    {site.process.badge}
                  </span>
                </div>
                <ul className="divide-y divide-agentos-line">
                  {site.process.steps.map((step) => (
                    <li key={step.num} className="flex items-baseline gap-4 px-5 py-4">
                      <span className="text-[12px] font-medium tabular-nums text-agentos-faint">{step.num}</span>
                      <span className="flex-1">
                        <span className="block text-[14px] font-semibold text-agentos-ink">{step.title}</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-agentos-muted">{step.desc}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="border-t border-agentos-line px-5 py-4 text-[11px] leading-snug text-agentos-faint">
                  {site.process.note}
                </p>
              </GlassPanel>
            </Reveal>
          </div>
        </section>

        {/* РЕЗУЛЬТАТЫ — цифры из кейсов, а не обещания */}
        <section aria-label={site.stats.label} className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-12">
            <Reveal>
              <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line sm:grid-cols-3">
                {site.stats.items.map((stat) => (
                  <div key={stat.label} className="bg-agentos-bg px-5 py-6">
                    <dd className="text-[28px] font-semibold leading-none tracking-[-1px] text-agentos-ink tabular-nums">
                      {stat.value}
                    </dd>
                    <dt className="mt-2 text-[13px] leading-snug text-agentos-muted">{stat.label}</dt>
                  </div>
                ))}
              </dl>
            </Reveal>
            <Reveal delay={0.06} className="mt-4">
              <p className="text-[12px] leading-[1.5] text-agentos-faint">
                {site.stats.note_before}
                <Link href={site.stats.link_href} className="underline underline-offset-4 hover:text-agentos-ink">
                  {site.stats.link_label}
                </Link>
                {site.stats.note_after}
              </p>
            </Reveal>
          </div>
        </section>

        {/* УСЛУГИ — три направления, каждое ведёт в свой раздел */}
        <section id="services" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead
                label={site.services.eyebrow}
                title={site.services.title}
                lead={site.services.lead}
              />
            </Reveal>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {site.services.items.map((service, index) => {
                const Icon = SERVICE_ICONS[service.id];
                return (
                  <Reveal key={service.id} delay={index * 0.07} className="h-full">
                    <SpotlightCard
                      href={service.href}
                      className={`flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 hover:border-agentos-ink sm:p-7 ${CARD_LIFT}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                          aria-hidden="true"
                        >
                          <Icon size={18} strokeWidth={1.5} />
                        </span>
                        <ArrowUpRight
                          size={16}
                          strokeWidth={1.5}
                          className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-agentos-ink"
                          aria-hidden="true"
                        />
                      </div>

                      <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                        {service.title}
                      </h3>
                      <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{service.desc}</p>

                      <ul className="mt-5 space-y-2.5">
                        {service.points.map((point) => (
                          <li key={point} className="flex gap-2.5 text-[13px] leading-[1.5] text-agentos-muted">
                            <Check size={13} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>

                      <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-[13px] font-medium text-agentos-ink">
                        {service.cta}
                        <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
                      </span>
                    </SpotlightCard>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* НАШ ПРОДУКТ — AI-консьерж: продуктовый сайт живёт на /en/concierge */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead label={site.product.eyebrow} title={site.product.title} lead={site.product.lead} />
            </Reveal>

            <Reveal className="mt-12">
              <SpotlightCard className="grid gap-8 rounded-agentos border border-agentos-ink bg-agentos-bg p-6 sm:p-7 lg:grid-cols-[1.35fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-agentos-ink px-2.5 py-1 text-[11px] font-medium text-white">
                      {site.product.badge}
                    </span>
                    <span className="rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                      {site.product.badge_secondary}
                    </span>
                  </div>

                  <h3 className="mt-5 text-[22px] font-semibold leading-[1.2] tracking-[-0.7px] text-agentos-ink sm:text-[26px]">
                    {site.product.article_title}
                  </h3>
                  <p className="mt-3 max-w-[520px] text-[14px] leading-[1.65] text-agentos-muted">
                    {site.product.article_text}
                  </p>

                  <ul className="mt-6 space-y-2.5">
                    {site.product.bullets.map((item) => (
                      <li key={item} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                        <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                    <Link
                      href={site.product.primary_cta.href}
                      className={`inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white hover:bg-agentos-graphite ${CTA_LIFT}`}
                    >
                      {site.product.primary_cta.label}
                      <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                    <Link
                      href={site.product.secondary_cta.href}
                      className={`inline-flex h-12 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink hover:bg-agentos-soft ${CTA_LIFT}`}
                    >
                      {site.product.secondary_cta.label}
                    </Link>
                  </div>

                  {/* Plain server-rendered link to the storefront: the menu and
                      the FeaturedAgents cards are JS-driven, and answer engines
                      must see the path to /en/marketplace without running JS. */}
                  <p className="mt-6 text-[13px] leading-[1.6] text-agentos-muted">
                    Need a ready-made agent instead of a custom build? Browse the catalog with prices and
                    checkout in the{' '}
                    <Link
                      href="/en/marketplace"
                      className="font-medium text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite"
                    >
                      agent store
                    </Link>
                    .
                  </p>
                </div>

                <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
                  <div className="flex items-center justify-between border-b border-agentos-line px-5 py-4">
                    <span className="text-[12px] uppercase tracking-[0.1em] text-agentos-faint">
                      {site.product.side_label}
                    </span>
                    <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-agentos-muted">
                      {site.product.side_status}
                    </span>
                  </div>
                  <ul className="divide-y divide-agentos-line">
                    {site.product.features.map((feature) => {
                      const Icon = FEATURE_ICONS[feature.id];
                      return (
                        <li key={feature.id} className="flex gap-4 px-5 py-4">
                          <span
                            className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                            aria-hidden="true"
                          >
                            <Icon size={16} strokeWidth={1.5} />
                          </span>
                          <span>
                            <span className="block text-[14px] font-semibold text-agentos-ink">{feature.title}</span>
                            <span className="mt-0.5 block text-[13px] leading-snug text-agentos-muted">
                              {feature.desc}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="border-t border-agentos-line px-5 py-4 text-[11px] leading-snug text-agentos-faint">
                    {site.product.note}
                  </p>
                </div>
              </SpotlightCard>
            </Reveal>
          </div>
        </section>

        {/* READY-MADE AGENTS — the marketplace shelf on the home page. Three
            cards from the public catalogue API; not glass, the home page already
            has one glass panel in the hero. */}
        <FeaturedAgents lang="en" />

        {/* УРОВНИ АВТОМАТИЗАЦИИ — три продукта (SMB / Mid-Market / Enterprise)
            сразу после AI-консьержа, как на русской главной: клиент сам
            выбирает уровень по цене и составу. Ниже — кейсы, затем доверие. */}
        <ProductTiers lang="en" />

        {/* ПОРТФОЛИО — карточки кейсов из общего источника data/agent-cases.ts */}
        <section id="portfolio" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead label={site.portfolio.eyebrow} title={site.portfolio.title} lead={site.portfolio.lead} />
            </Reveal>

            <Reveal delay={0.06} className="mt-4">
              <p className="max-w-[620px] text-[12px] leading-[1.5] text-agentos-faint">
                Demo scenarios, not client results. We are taking our first pilot clients.
              </p>
            </Reveal>

            <Reveal delay={0.12} className="mt-4 flex flex-wrap items-center gap-4">
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white hover:bg-agentos-graphite ${CTA_LIFT}`}
              >
                Discuss pilot
              </a>
              <Link
                href="/en/ai-agents#work"
                className="text-[13px] text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink"
              >
                First pilot clients
              </Link>
            </Reveal>

            <div className="mt-12 grid gap-4 sm:grid-cols-2">
              {cases.map((item, index) => (
                <Reveal
                  key={item.slug}
                  delay={(index % 2) * 0.07}
                  className={`h-full ${index === 0 ? 'sm:col-span-2' : ''}`}
                >
                  <SpotlightCard
                    href={`/en/ai-agents/work/${item.slug}`}
                    className={`flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 hover:border-agentos-ink ${CARD_LIFT}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] uppercase tracking-[0.08em] text-agentos-faint">{item.agentType}</span>
                      <ArrowUpRight
                        size={16}
                        strokeWidth={1.5}
                        className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-agentos-ink"
                        aria-hidden="true"
                      />
                    </div>

                    <h3 className="mt-3 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">{item.title}</h3>
                    <p
                      className={`mt-2 text-[14px] leading-[1.6] text-agentos-muted ${
                        index === 0 ? 'max-w-[640px]' : 'line-clamp-2'
                      }`}
                    >
                      {item.subtitle}
                    </p>

                    <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-5">
                      {item.metrics.slice(0, 2).map((metric) => (
                        <span key={metric.label} className="inline-flex items-baseline gap-1.5">
                          <span className="text-[15px] font-semibold tabular-nums text-agentos-ink">{metric.value}</span>
                          <span className="text-[12px] text-agentos-faint">{metric.label}</span>
                        </span>
                      ))}
                    </div>
                  </SpotlightCard>
                </Reveal>
              ))}
            </div>

            <Link
              href={site.portfolio.all_href}
              className="mt-8 inline-flex items-center gap-1.5 text-[14px] font-medium text-agentos-ink underline underline-offset-4"
            >
              {site.portfolio.all_label}
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* СЛОВО ОСНОВАТЕЛЯ — доверие перед финальной формой заявки */}
        <FounderBlock lang="en" />

        {/* FAQ — the EN twin of the RU block: same questions from
            data/site-en.json, visible <h3> headings for answer engines, and the
            FAQPage JSON-LD built from that same array. */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead id="faq-title" label={site.faq.eyebrow} title={site.faq.title} lead={site.faq.lead} />
            </Reveal>

            <div className="mt-12 grid gap-4 md:grid-cols-2">
              {site.faq.items.map((item, index) => (
                <Reveal key={item.q} delay={(index % 2) * 0.05} className="h-full">
                  <article className="h-full rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
                    <h3 className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">{item.q}</h3>
                    <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">{item.a}</p>
                  </article>
                </Reveal>
              ))}
            </div>

            <FaqJsonLd items={site.faq.items} id="mono-faq-jsonld-en" />
          </div>
        </section>

        {/* CTA — инверсный блок, как на русской главной */}
        <section
          id="cta"
          className="relative scroll-mt-20 overflow-hidden border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk"
        >
          {/* Тот же блик, что на русской главной: декор под контентом. */}
          <Beam />
          <div className="relative mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <Reveal>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">{site.cta.eyebrow}</p>
              <h2 className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] sm:text-[42px]">
                {site.cta.title_a}
                <span className="block text-agentos-inverseMuted">{site.cta.title_b}</span>
              </h2>
              <p className="mt-5 max-w-[520px] text-[15px] leading-[1.65] text-agentos-inverseMuted">{site.cta.lead}</p>
            </Reveal>

            <Reveal delay={0.1} className="flex flex-col gap-3 sm:flex-row">
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition duration-200 hover:opacity-85 motion-safe:hover:-translate-y-0.5"
              >
                {site.cta.primary.label}
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </a>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
