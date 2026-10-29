import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, MessageSquare } from 'lucide-react';

import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import { buildMetadata } from '@/lib/meta';
import { FREE_TRIAL_MESSAGES, WIDGET_PLANS_EN } from '@/data/agent-packages';

/**
 * /en/pricing — английский двойник /pricing.
 *
 * Структура повторяет русскую страницу: шапка, центрированный заголовок,
 * три карточки тарифов и блок «как подключить» — оплата счётом, без
 * самостоятельного checkout. Отличия ровно три:
 *  1. Тарифы берутся из WIDGET_PLANS_EN (USD, английские описания), а не из
 *     WIDGET_PLANS: русский каталог читают кабинет и тесты.
 *  2. Все ссылки ведут в /en/* (или в /register, /login, Telegram) — на
 *     русский /dashboard отсюда попадать нельзя: английского кабинета нет, и
 *     клиент оказался бы в русском интерфейсе.
 *  3. Добавлен подвал: страница публичная, и на неё ссылаются лендинг и шапка.
 *
 * CTA карточек намеренно ведут в Telegram, а не в plan.cta из каталога: там
 * лежит «Start free» для лендинга, а здесь человек уже выбирает платный тариф,
 * и единственный работающий путь — счёт и ручная активация.
 */

export const metadata: Metadata = buildMetadata({
  title: 'AI concierge pricing — Start $49, Growth $99, Premium $199',
  description: `AI concierge pricing in USD: Start — $49/mo, Growth — $99/mo, Premium — $199/mo. Free start with ${FREE_TRIAL_MESSAGES} dialogues, then a subscription sized to your request volume.`,
  path: '/en/pricing',
  languages: { ru: '/pricing', en: '/en/pricing', 'x-default': '/en/pricing' },
});

/**
 * Самостоятельного checkout нет: тариф подключаем вручную — счёт, оплата
 * переводом/картой и активация в кабинете. Поэтому единственный CTA ведёт в
 * Telegram, а не на мёртвую внешнюю страницу оплаты.
 */
const CONTACT_URL = 'https://t.me/mono_supporty';

/** Общие классы нижних кнопок: те же, что на русской странице тарифов. */
const SECONDARY_LINK =
  'inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function EnPricingPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-10 sm:px-8 sm:py-14">
        <Link
          href="/en/concierge"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          Back to the concierge
        </Link>

        <div className="mx-auto mt-8 max-w-[640px] text-center">
          <Eyebrow>Pricing</Eyebrow>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-[-1.2px] text-agentos-ink sm:text-[40px]">
            Choose a plan for your company
          </h1>
          <p className="mt-4 text-[15px] leading-[1.65] text-agentos-muted">
            A free start — {FREE_TRIAL_MESSAGES} dialogues without a card. When the limit
            runs out the concierge pauses: a plan puts it back to work and removes the cap.
          </p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {WIDGET_PLANS_EN.map((plan) => (
            <Card
              key={plan.id}
              className={
                plan.popular
                  ? 'flex flex-col border-agentos-ink ring-1 ring-agentos-ink/25'
                  : 'flex flex-col border-agentos-line'
              }
            >
              <div className="flex items-start justify-between gap-3 px-5 pt-5">
                <div>
                  <Eyebrow>{plan.popular ? 'Recommended' : 'Plan'}</Eyebrow>
                  <h2 className="mt-2 text-[18px] font-semibold tracking-[-0.3px] text-agentos-ink">
                    {plan.title}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-[24px] font-semibold leading-none tracking-[-0.8px] text-agentos-ink">
                    {plan.price}
                  </p>
                  <p className="mt-1 text-[11px] leading-tight text-agentos-subtle">{plan.term}</p>
                </div>
              </div>

              <p className="mt-3 px-5 text-[13px] leading-[1.55] text-agentos-muted">{plan.desc}</p>

              {typeof plan.free_messages === 'number' && (
                <p className="mt-3 px-5 text-[12px] font-medium text-agentos-graphite">
                  {plan.free_messages} free dialogues before you pay
                </p>
              )}

              <ul className="mt-4 flex-1 space-y-2 px-5 pb-1">
                {plan.features.map((feature) => (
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
                <a
                  href={CONTACT_URL}
                  target="_blank"
                  rel="noreferrer"
                  className={
                    plan.popular
                      ? 'flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card'
                      : 'flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card'
                  }
                >
                  Contact us
                  <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
                </a>
              </div>
            </Card>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-[13px]">
          <Link
            href="/register"
            className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            Start free
          </Link>
          <Link href="/en/concierge" className={SECONDARY_LINK}>
            Product overview
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </Link>
          <a href={CONTACT_URL} target="_blank" rel="noreferrer" className={SECONDARY_LINK}>
            <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
            Ask a question
          </a>
        </div>

        <Card className="mt-14">
          <div className="max-w-[640px] px-5 py-6 sm:px-7">
            <Eyebrow>How to subscribe</Eyebrow>
            <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
              Invoice, payment and activation — set up for you
            </h2>
            <p className="mt-3 text-[13px] leading-[1.65] text-agentos-muted">
              Message us on Telegram: we confirm the plan, issue an invoice for your company
              and switch the plan on in your dashboard once the payment lands. The free-limit
              cap is lifted automatically — the snippet on your site stays as it is. Pay by
              bank transfer in USD; by card through the bank link we send with the invoice.
            </p>
          </div>
        </Card>

        {/* Кросс-ссылка на студию: продукт и бренд разделены, и человек, которому
            нужен сайт или агент под ключ, не должен искать это в меню. */}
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
