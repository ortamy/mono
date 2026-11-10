import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Clock,
  Compass,
  Handshake,
  Info,
  Link2,
  Search,
  Sparkles,
  Wallet,
} from 'lucide-react';

import { CommissionCalculator } from '@/components/partners/commission-calculator';
import { PARTNER_COPY, type PartnerLang } from '@/components/partners/partner-copy';
import { PartnerRegisterForm } from '@/components/partners/partner-register-form';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import { PARTNER_OFFERS, offerHref, offerName, partnerOffersByCategory } from '@/lib/partners/offers';

/**
 * Тело партнёрского лендинга: одно на `/partners` и `/en/partners`.
 *
 * Страница больше не продаёт конкретные продукты: она продаёт доступ к каталогу
 * AI-агентов. Поэтому здесь нет ни одного имени продукта — только категории из
 * `partnerOffersByCategory()` и позиции из `PARTNER_OFFERS`. Новый агент
 * появляется в каталоге и калькуляторе без правки этого файла.
 *
 * Публичная страница без данных: партнёрские суммы и клиенты живут в
 * /partners/dashboard за авторизацией. Здесь только условия, механика и форма
 * регистрации — её можно безопасно отдавать статикой.
 *
 * Стиль — те же токены agentos, что у /pricing и кабинета. Форма и калькулятор
 * клиентские, остальное — серверная статика. Копирайт обоих языков лежит в
 * `partner-copy.ts`; числа и ставки приходят из `lib/partners/offers.ts`, поэтому
 * каталог, калькулятор и условия не могут показать разные суммы.
 *
 * Шапка и подвал — не здесь: их рендерят тонкие обёртки `app/partners/page.tsx`
 * и `app/en/partners/page.tsx`. Компонент отдаёт только `<main>`, чтобы chrome не
 * дублировался. Кабинет и вход остаются русскими и одними на обе локали.
 */
const AUDIENCE_ICONS = {
  agency: Building2,
  seo: Search,
  consultant: Compass,
} as const;

/** Иконки шагов регистрации: регистрация → ссылка → выплаты. */
const STEP_ICONS = [Handshake, Link2, Wallet] as const;

export default function PartnerLanding({ lang }: { lang: PartnerLang }) {
  const copy = PARTNER_COPY[lang];
  const groups = partnerOffersByCategory();

  return (
    <main id="main-content">
      {/* HERO */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto grid max-w-[1100px] gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:py-24">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Eyebrow>{copy.hero.eyebrow}</Eyebrow>
              <span className="inline-flex items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2 py-1 text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-graphite">
                <Sparkles size={11} strokeWidth={1.8} aria-hidden="true" className="text-agentos-ink" />
                {copy.hero.badge(PARTNER_OFFERS.length)}
              </span>
            </div>
            <h1 className="mt-4 max-w-[720px] text-[34px] font-semibold leading-[1.08] tracking-[-1.4px] text-agentos-ink sm:text-[46px]">
              {copy.hero.title}
            </h1>
            <p className="mt-5 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {copy.hero.lead}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="#join"
                className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.hero.primaryCta}
                <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
              <Link
                href="/partners/login"
                className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.hero.secondaryCta}
              </Link>
            </div>

            <ul className="mt-8 grid gap-2.5 sm:grid-cols-2">
              {copy.hero.bullets.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] leading-[1.5] text-agentos-graphite">
                  <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[2px] shrink-0 text-agentos-up" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <CommissionCalculator lang={lang} />
        </div>
      </section>

      {/* КАТАЛОГ ПО КАТЕГОРИЯМ */}
      <section
        aria-labelledby="partner-catalog-title"
        className="border-b border-agentos-line bg-agentos-card"
      >
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-[640px]">
            <Eyebrow>{copy.catalog.eyebrow}</Eyebrow>
            <h2
              id="partner-catalog-title"
              className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]"
            >
              {copy.catalog.title}
            </h2>
            <p className="mt-4 text-[14px] leading-[1.7] text-agentos-muted">{copy.catalog.lead}</p>
          </div>

          <div className="mt-8 grid gap-x-10 gap-y-8 md:grid-cols-2">
            {groups.map((group) => (
              <section key={group.category} aria-labelledby={`partner-cat-${group.category}`}>
                <div className="flex items-baseline justify-between gap-3 border-b border-agentos-line pb-2">
                  <h3
                    id={`partner-cat-${group.category}`}
                    className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle"
                  >
                    {copy.catalog.categories[group.category]}
                  </h3>
                  <span className="font-mono text-[10px] tabular-nums text-agentos-subtle">
                    {group.offers.length}
                  </span>
                </div>

                <ul className="divide-y divide-agentos-line">
                  {group.offers.map((offer) => (
                    <li key={offer.id}>
                      <Link
                        href={offerHref(offer)}
                        className="group flex items-center justify-between gap-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-agentos-ink transition-colors group-hover:text-agentos-graphite group-hover:underline">
                            {offerName(offer, lang)}
                          </span>
                          <span className="mt-0.5 block text-[11px] tabular-nums text-agentos-subtle">
                            {copy.catalog.priceLabel(offer)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-[12px] font-semibold tabular-nums text-agentos-ink">
                            {copy.catalog.payoutLabel(offer)}
                          </span>
                          <ArrowUpRight
                            size={13}
                            strokeWidth={1.7}
                            aria-hidden="true"
                            className="text-agentos-subtle"
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <p className="mt-8 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-bg px-4 py-3 text-[12px] leading-[1.6] text-agentos-graphite">
            <Info size={13} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0 text-agentos-subtle" />
            {copy.catalog.growth}
          </p>
        </div>
      </section>

      {/* УСЛОВИЯ: ДВА ПРАВИЛА */}
      <section aria-labelledby="partner-terms-title" className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-[640px]">
            <Eyebrow>{copy.terms.eyebrow}</Eyebrow>
            <h2
              id="partner-terms-title"
              className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]"
            >
              {copy.terms.title}
            </h2>
            <p className="mt-4 text-[14px] leading-[1.7] text-agentos-muted">{copy.terms.lead}</p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.terms.oneTime.label}
              </p>
              <p className="mt-3 text-[48px] font-semibold leading-none tracking-[-2px] tabular-nums text-agentos-ink">
                {copy.terms.oneTime.rate}
              </p>
              <p className="mt-4 max-w-[340px] text-[13px] leading-[1.6] text-agentos-muted">
                {copy.terms.oneTime.note}
              </p>
            </div>

            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                {copy.terms.subscription.label}
              </p>
              <p className="mt-3 text-[48px] font-semibold leading-none tracking-[-2px] tabular-nums text-agentos-ink">
                {copy.terms.subscription.rate}
              </p>
              <p className="mt-4 max-w-[340px] text-[13px] leading-[1.6] text-agentos-muted">
                {copy.terms.subscription.note}
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-control border border-agentos-line bg-agentos-card px-4 py-3 text-[13px] leading-[1.55] text-agentos-graphite">
            {copy.terms.example}
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
              <p className="flex items-center gap-2 text-[12px] font-medium text-agentos-ink">
                <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
                {copy.terms.window.title}
              </p>
              <p className="mt-1.5 text-[12px] leading-[1.55] text-agentos-muted">
                {copy.terms.window.text}
              </p>
            </div>
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
              <p className="flex items-center gap-2 text-[12px] font-medium text-agentos-ink">
                <Wallet size={14} strokeWidth={1.8} aria-hidden="true" />
                {copy.terms.payout.title}
              </p>
              <p className="mt-1.5 text-[12px] leading-[1.55] text-agentos-muted">
                {copy.terms.payout.text}
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
            <Eyebrow>{copy.terms.rulesEyebrow}</Eyebrow>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {copy.terms.rules.map((rule) => (
                <li key={rule} className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite">
                  <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[3px] shrink-0 text-agentos-up" />
                  {rule}
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-4 text-[12px] leading-[1.55] text-agentos-subtle">{copy.terms.note}</p>
        </div>
      </section>

      {/* КОМУ ПОДХОДИТ */}
      <section className="border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-[640px]">
            <Eyebrow>{copy.audience.eyebrow}</Eyebrow>
            <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
              {copy.audience.title}
            </h2>
            <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">{copy.audience.lead}</p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {copy.audience.items.map((item) => {
              const Icon = AUDIENCE_ICONS[item.icon];
              return (
                <Card key={item.title} className="p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{item.text}</p>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* КАК ЭТО РАБОТАЕТ */}
      <section className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-[640px]">
            <Eyebrow>{copy.steps.eyebrow}</Eyebrow>
            <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
              {copy.steps.title}
            </h2>
          </div>

          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {copy.steps.items.map((step, index) => {
              const Icon = STEP_ICONS[index] ?? Handshake;
              return (
                <li key={step.num} className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-medium tabular-nums tracking-[0.1em] text-agentos-subtle">
                      {step.num}
                    </span>
                    <Icon size={16} strokeWidth={1.7} aria-hidden="true" className="text-agentos-subtle" />
                  </div>
                  <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{step.text}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* РЕГИСТРАЦИЯ */}
      <section id="join" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_420px]">
          <div>
            <Eyebrow>{copy.join.eyebrow}</Eyebrow>
            <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
              {copy.join.title}
            </h2>
            <p className="mt-3 max-w-[520px] text-[14px] leading-[1.65] text-agentos-muted">
              {copy.join.lead}
            </p>

            <ul className="mt-6 space-y-3">
              {copy.join.bullets.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite">
                  <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[3px] shrink-0 text-agentos-up" />
                  {item}
                </li>
              ))}
            </ul>

            <p className="mt-6 text-[13px] text-agentos-muted">
              {copy.join.loginPrompt}{' '}
              <Link href="/partners/login" className="font-medium text-agentos-ink underline underline-offset-4">
                {copy.join.loginLink}
              </Link>
            </p>
          </div>

          <Card className="p-5 sm:p-6">
            <PartnerRegisterForm lang={lang} />
          </Card>
        </div>
      </section>

      {/* FAQ */}
      <section>
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-[640px]">
            <Eyebrow>{copy.faq.eyebrow}</Eyebrow>
            <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
              {copy.faq.title}
            </h2>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {copy.faq.items.map((item) => (
              <Card key={item.q} className="p-5">
                <h3 className="text-[14px] font-semibold leading-[1.4] tracking-[-0.2px] text-agentos-ink">
                  {item.q}
                </h3>
                <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{item.a}</p>
              </Card>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-5 py-4">
            <p className="text-[13px] leading-[1.55] text-agentos-muted">{copy.faq.contactText}</p>
            <a
              href="https://t.me/mono_supporty"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-agentos-ink underline underline-offset-4"
            >
              {copy.faq.contactLink}
              <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
            </a>
            <a
              href={`mailto:${copy.faq.contactEmail}`}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-agentos-ink underline underline-offset-4"
            >
              {copy.faq.contactEmail}
              <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
