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
import WidgetLauncher from '@/components/widget/widget-launcher';
import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import { MONO_MAIN_EN_API_KEY } from '@/lib/pilot-clients';
import { getAgentCases } from '@/data/agent-cases';
import type { SiteEnConfig } from '@/lib/data-types';

/**
 * /en — английская главная студии mono.
 *
 * Это перевод и пересборка app/page.tsx, а не второй источник правды: тексты
 * лежат в data/site-en.json, кейсы берутся из общего AGENT_CASES через
 * getAgentCases('en'), поэтому карточки не расходятся с /en/agents.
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

/** Шапка секции: тот же ритм, что на русской главной. */
function SectionHead({ label, title, lead }: { label: string; title: string; lead?: string }) {
  return (
    <>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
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
        {/* HERO — позиционирование студии и две точки входа: заявка и кейсы */}
        <section className="relative overflow-hidden border-b border-agentos-line">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-40 h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle_at_center,rgba(10,10,10,0.07),transparent_65%)]"
          />

          <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
                <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
                {site.hero.eyebrow}
              </span>

              <h1 className="mt-7 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[56px]">
                {site.hero.title_a} <span className="text-agentos-muted">{site.hero.title_b}</span>
              </h1>

              <p className="mt-6 max-w-[560px] text-[16px] leading-[1.6] text-agentos-ink sm:text-[18px]">
                {site.hero.lead}
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Link
                  href={site.hero.primary_cta.href}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                >
                  {site.hero.primary_cta.label}
                  <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Link>
                <Link
                  href={site.hero.secondary_cta.href}
                  className="inline-flex h-12 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  {site.hero.secondary_cta.label}
                </Link>
              </div>

              <ul className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-agentos-muted">
                {site.hero.bullets.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <Check size={13} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-agentos border border-agentos-line bg-agentos-card">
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
            </div>
          </div>
        </section>

        {/* РЕЗУЛЬТАТЫ — цифры из кейсов, а не обещания */}
        <section aria-label={site.stats.label} className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-12">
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
            <p className="mt-4 text-[12px] leading-[1.5] text-agentos-faint">
              {site.stats.note_before}
              <Link href={site.stats.link_href} className="underline underline-offset-4 hover:text-agentos-ink">
                {site.stats.link_label}
              </Link>
              {site.stats.note_after}
            </p>
          </div>
        </section>

        {/* УСЛУГИ — три направления, каждое ведёт в свой раздел */}
        <section id="services" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead
              label={site.services.eyebrow}
              title={site.services.title}
              lead={site.services.lead}
            />

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {site.services.items.map((service) => {
                const Icon = SERVICE_ICONS[service.id];
                return (
                  <Link
                    key={service.id}
                    href={service.href}
                    className="group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-colors hover:border-agentos-ink sm:p-7"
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
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* НАШ ПРОДУКТ — AI-консьерж: продуктовый сайт живёт на /en/concierge */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead label={site.product.eyebrow} title={site.product.title} lead={site.product.lead} />

            <article className="mt-12 grid gap-8 rounded-agentos border border-agentos-ink bg-agentos-bg p-6 sm:p-7 lg:grid-cols-[1.35fr_1fr] lg:items-center">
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
                    className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                  >
                    {site.product.primary_cta.label}
                    <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                  <Link
                    href={site.product.secondary_cta.href}
                    className="inline-flex h-12 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                  >
                    {site.product.secondary_cta.label}
                  </Link>
                </div>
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
            </article>
          </div>
        </section>

        {/* ПОРТФОЛИО — карточки кейсов из общего источника data/agent-cases.ts */}
        <section id="portfolio" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead label={site.portfolio.eyebrow} title={site.portfolio.title} lead={site.portfolio.lead} />

            <p className="mt-4 max-w-[620px] text-[12px] leading-[1.5] text-agentos-faint">
              Demo scenarios, not client results. We are taking our first pilot clients.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Link
                href="/en/contact"
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                Discuss pilot
              </Link>
              <Link
                href="/en/agents#work"
                className="text-[13px] text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink"
              >
                First pilot clients
              </Link>
            </div>

            <div className="mt-12 grid gap-4 sm:grid-cols-2">
              {cases.map((item, index) => (
                <Link
                  key={item.slug}
                  href={`/en/agents/work/${item.slug}`}
                  className={`group flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-colors hover:border-agentos-ink ${
                    index === 0 ? 'sm:col-span-2' : ''
                  }`}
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
                </Link>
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

        {/* CTA — инверсный блок, как на русской главной */}
        <section id="cta" className="scroll-mt-20 border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">{site.cta.eyebrow}</p>
              <h2 className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] sm:text-[42px]">
                {site.cta.title_a}
                <span className="block text-agentos-inverseMuted">{site.cta.title_b}</span>
              </h2>
              <p className="mt-5 max-w-[520px] text-[15px] leading-[1.65] text-agentos-inverseMuted">{site.cta.lead}</p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href={site.cta.primary.href}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition-colors hover:opacity-85"
              >
                {site.cta.primary.label}
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
              <a
                href={site.cta.secondary.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-[var(--mono-inverse-line)] px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-[var(--mono-inverse-soft)]"
              >
                {site.cta.secondary.label}
                <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />

      {/*
        Английский виджет: отдельный ключ (MONO_MAIN_EN) с lang='en', поэтому
        приветствие, подписи и быстрые кнопки приходят на английском из
        /api/widget/config. Тот же public/widget.js, что на русских страницах.
      */}
      <WidgetLauncher apiKey={MONO_MAIN_EN_API_KEY} lang="en" />
    </div>
  );
}
