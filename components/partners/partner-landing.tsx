import { Fragment } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Clock,
  Code2,
  Compass,
  Handshake,
  Info,
  Link2,
  Percent,
  Sparkles,
  Wallet,
} from 'lucide-react';

import { CommissionCalculator } from '@/components/partners/commission-calculator';
import { PARTNER_COPY } from '@/components/partners/partner-copy';
import { PartnerRegisterForm } from '@/components/partners/partner-register-form';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import {
  PARTNER_TRACKS,
  formatTierPriceWithPeriod,
  type PartnerLang,
} from '@/lib/partner-tiers';
import { cn } from '@/lib/utils';

/**
 * Тело партнёрского лендинга: одно на `/partners` и `/en/partners`.
 *
 * Публичная страница без данных: партнёрские суммы и клиенты живут в
 * /partners/dashboard за авторизацией. Здесь только условия, объяснение
 * механики и форма регистрации — её можно безопасно отдавать статикой.
 *
 * Стиль — те же токены agentos, что у /pricing и кабинета. Форма и калькулятор
 * клиентские, остальное — серверная статика. Копирайт обоих языков лежит в
 * `partner-copy.ts`, поэтому две страницы не расходятся по структуре; числа
 * приходят из `lib/partner-tiers.ts`, поэтому таблица ставок и «Лестница» не
 * могут показать разные суммы.
 *
 * Шапка и подвал — не здесь: их рендерят тонкие обёртки `app/partners/page.tsx`
 * и `app/en/partners/page.tsx` (у каждой свой `<html lang>`-контракт страницы).
 * Компонент отдаёт только `<main>`, чтобы chrome не дублировался.
 *
 * Кабинет `/partners/dashboard` и вход `/partners/login` — русские и одни на
 * обе локали: это отдельный авторизованный продукт, его перевод в эту задачу не
 * входит. EN-страница честно ссылается на них же.
 */
const AUDIENCE_ICONS = {
  agency: Building2,
  consultant: Compass,
  integrator: Code2,
} as const;

/** Иконки шагов регистрации: регистрация → ссылка → выплаты. */
const STEP_ICONS = [Handshake, Link2, Wallet] as const;

/** Ширина полосы в «Лестнице»: даже минимальная выплата должна быть видна. */
function barWidth(ratio: number): string {
  return `${Math.max(2, Math.round(ratio * 100))}%`;
}

export default function PartnerLanding({ lang }: { lang: PartnerLang }) {
  const copy = PARTNER_COPY[lang];

  return (
    <main id="main-content">
        {/* HERO */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1100px] gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start lg:py-24">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Eyebrow>{copy.hero.eyebrow}</Eyebrow>
                <span className="inline-flex items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2 py-1 text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-graphite">
                  <Sparkles size={11} strokeWidth={1.8} aria-hidden="true" className="text-agentos-ink" />
                  {copy.hero.badge}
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

        {/* ЛЕСТНИЦА: Client Flow → Agent OS → Custom Architecture */}
        <section
          aria-labelledby="partner-ladder-title"
          className="border-b border-agentos-line bg-agentos-card"
        >
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-center">
            <div>
              <Eyebrow>{copy.ladder.eyebrow}</Eyebrow>
              <h2
                id="partner-ladder-title"
                className="mt-3 max-w-[620px] text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]"
              >
                {copy.ladder.title}
              </h2>
              <p className="mt-4 max-w-[560px] text-[14px] leading-[1.7] text-agentos-muted">
                {copy.ladder.lead}
              </p>

              <p className="mt-4 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-graphite">
                <Info
                  size={13}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-agentos-subtle"
                />
                {copy.ladder.entryNote}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                <Link
                  href={copy.ladder.agentOsLink.href}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  {copy.ladder.agentOsLink.label}
                  <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
                </Link>
                <Link
                  href={copy.ladder.enterpriseLink.href}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  {copy.ladder.enterpriseLink.label}
                  <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <Card className="bg-agentos-bg p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Eyebrow>{copy.ladder.comparisonEyebrow}</Eyebrow>
                  <p className="mt-2 text-[12px] leading-[1.55] text-agentos-muted">
                    {copy.ladder.comparisonHint}
                  </p>
                </div>
                <span className="shrink-0 rounded-control border border-agentos-line bg-agentos-card px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                  {copy.ladder.badge}
                </span>
              </div>

              <div className="mt-5 space-y-5">
                {copy.ladder.rows.map((row) => (
                  <div key={row.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[13px] font-medium text-agentos-ink">{row.label}</p>
                      <p className="text-[15px] font-semibold tabular-nums text-agentos-ink">
                        {row.amount}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] tabular-nums text-agentos-subtle">
                      {row.caption} · {row.note}
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
                      <div
                        className={cn('h-full rounded-full', row.highlight ? 'bg-agentos-ink' : 'bg-agentos-graphite')}
                        style={{ width: barWidth(row.ratio) }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-agentos-line pt-4">
                <p className="text-[12px] leading-[1.55] text-agentos-muted">{copy.ladder.footer}</p>
                <p className="mt-1.5 text-[10px] leading-[1.5] text-agentos-subtle">
                  {copy.ladder.mathNote}
                </p>
              </div>
            </Card>
          </div>
        </section>

        {/* КОМУ ПОДХОДИТ */}
        <section className="border-b border-agentos-line">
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
        <section className="border-b border-agentos-line bg-agentos-card">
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
                  <li key={step.num} className="rounded-agentos border border-agentos-line bg-agentos-bg p-5">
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

        {/* УСЛОВИЯ */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
              <div>
                <Eyebrow>{copy.terms.eyebrow}</Eyebrow>
                <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                  {copy.terms.title}
                </h2>
                <p className="mt-3 max-w-[560px] text-[14px] leading-[1.65] text-agentos-muted">
                  {copy.terms.lead}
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
              </div>

              <Card className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Eyebrow>{copy.terms.ratesEyebrow}</Eyebrow>
                    <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">
                      {copy.terms.ratesHint}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <Percent size={18} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                </div>

                <table className="mt-4 w-full border-collapse text-left">
                  <caption className="sr-only">{copy.terms.ratesEyebrow}</caption>
                  <thead>
                    <tr className="border-b border-agentos-line">
                      <th
                        scope="col"
                        className="pb-2 text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle"
                      >
                        {copy.terms.levelColumn}
                      </th>
                      <th
                        scope="col"
                        className="pb-2 text-right text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle"
                      >
                        {copy.terms.rateColumn}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {PARTNER_TRACKS.map((track) => (
                      <Fragment key={track.id}>
                        <tr>
                          <th
                            colSpan={2}
                            scope="colgroup"
                            className="pt-3 pb-1 text-left text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-graphite"
                          >
                            {track.label}
                          </th>
                        </tr>
                        {track.tiers.map((item) => (
                          <tr key={item.id} className="border-b border-agentos-line last:border-b-0">
                            <td className="py-2 pr-3 text-[12px] text-agentos-muted">
                              <span className="font-medium text-agentos-ink">{item.name}</span>
                              <span className="ml-1.5 tabular-nums text-agentos-subtle">
                                {formatTierPriceWithPeriod(item, lang)}
                              </span>
                            </td>
                            <td className="py-2 text-right text-[13px] font-semibold tabular-nums text-agentos-ink">
                              {item.rate}%
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>

            <div className="mt-10">
              <div className="relative grid gap-6 sm:grid-cols-3">
                <span
                  aria-hidden="true"
                  className="absolute left-2 right-2 top-2 hidden h-px bg-agentos-line sm:block"
                />
                {copy.terms.timeline.map((stage, index) => (
                  <div key={stage.phase} className="relative">
                    <span className="relative z-10 flex h-4 w-4 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg">
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          index === 0 ? 'bg-agentos-ink' : 'bg-agentos-faint',
                        )}
                      />
                    </span>
                    <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {stage.phase}
                    </p>
                    <p className="mt-1 text-[14px] font-medium text-agentos-ink">{stage.title}</p>
                    <p className="mt-1.5 max-w-[340px] text-[12px] leading-[1.55] text-agentos-muted">
                      {stage.text}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-6 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-card px-4 py-3 text-[12px] leading-[1.6] text-agentos-muted">
                <Info
                  size={14}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-agentos-subtle"
                />
                {copy.terms.scaleNote}
              </p>

              <Card className="mt-6 p-5 sm:p-6">
                <Eyebrow>{copy.terms.rulesEyebrow}</Eyebrow>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {copy.terms.rules.map((rule) => (
                    <li
                      key={rule}
                      className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite"
                    >
                      <Check
                        size={14}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="mt-[3px] shrink-0 text-agentos-up"
                      />
                      {rule}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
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

            <div className="mt-8 grid gap-4 md:grid-cols-3">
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
            </div>
          </div>
        </section>
      </main>
  );
}
