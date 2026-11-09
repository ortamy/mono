import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, MessageSquare } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import IntelligenceSection from '@/components/pricing/intelligence-section';
import { OsPurchaseCard } from '@/components/pricing/os-purchase-card';
import { OFFER_LADDER } from '@/data/offers';
import { buildMetadata } from '@/lib/meta';

/**
 * /pricing — витрина трёх уровней бизнеса, а не подписок на виджет.
 *
 * Раньше страница продавала три подписки AI-консьержа из
 * data/agent-packages.ts. После смены бизнес-стратегии продаём три уровня
 * автоматизации: SMB «Клиентский поток», Mid-Market Agent OS и Enterprise AI.
 *
 * Цены, состав и ссылки берутся из OFFER_LADDER (data/offers.ts) — того же
 * каталога, из которого считаются карточки на главной и на /for-small-business. Поэтому
 * /pricing не может снова разъехаться с офферной лестницей: цена меняется в
 * одном месте, а страница только рендерит. Сверку держит tests/site-header.test.mts.
 *
 * Страница серверная, но блок Agent OS — клиентский остров: $29/мес покупается
 * сразу, без счёта и менеджера. Внедрение по-прежнему оплачивается по счёту.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Тарифы и решения для бизнеса',
  description:
    'Agent OS — $29/мес: кабинет, 1000 кредитов и покупка агентов. SMB «Клиентский поток» — $1,000 setup + $300/мес, внедрение Agent OS — от $5,000, Enterprise AI — от $100,000.',
  path: '/pricing',
  languages: { ru: '/pricing', en: '/en/pricing', 'x-default': '/pricing' },
});

/** Единственный канал для счёта: внедрение подключается вручную, не картой. */
const CONTACT_URL = 'https://t.me/mono_supporty';

/** Общие классы нижних кнопок: те же, что на английской странице тарифов. */
const SECONDARY_LINK =
  'inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function PricingPage() {
  const copy = OFFER_LADDER.ru;

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-10 sm:px-8 sm:py-14">
        <Link
          href="/for-small-business"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          Все решения
        </Link>

        <div className="mx-auto mt-8 max-w-[640px] text-center">
          <Eyebrow>Тарифы</Eyebrow>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-[-1.2px] text-agentos-ink sm:text-[40px]">
            Тарифы и решения для бизнеса
          </h1>
          <p className="mt-4 text-[15px] leading-[1.65] text-agentos-muted">
            Agent OS подключается сразу за $29/мес: кабинет, 1000 кредитов и покупка
            готовых агентов. Ниже — уровни внедрения для команд, которым нужен
            кастомный контур; они оплачиваются по счёту.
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
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-agentos-ink px-2 py-0.5 text-meta font-medium uppercase tracking-[0.08em] text-agentos-ink">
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

        {/* Сноска из каталога: без неё $5,000 (пилот) читается как вся Agent OS. */}
        <p className="mt-5 max-w-[620px] text-small text-agentos-subtle">
          {copy.footnote}
        </p>

        <IntelligenceSection lang="ru" />

        {/*
          Оплата: Agent OS — самостоятельная подписка $29/мес, внедрение SMB и
          Enterprise — по счёту и этапам. Крипта остаётся способом оплаты счёта.
        */}
        <Card className="mt-10">
          <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div className="max-w-[560px]">
              <Eyebrow>Оплата</Eyebrow>
              <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
                Подписка Agent OS и счёт на внедрение
              </h2>
              <p className="mt-2 text-[13px] leading-[1.65] text-agentos-muted">
                Agent OS — $29/мес, оплачивается на этой странице картой или криптой.
                SMB — $1,000 за запуск и $300/мес, внедрение Agent OS — от $5,000,
                Enterprise AI — от $100,000. Внедрение выставляем счётом на компанию или ИП:
                переводом в USD, картой по ссылке банка или USDT/USDC.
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
                Обсудить счёт
              </a>
            </div>
          </div>
        </Card>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-[13px]">
          <Link href="/for-small-business" className={SECONDARY_LINK}>
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
            К решениям
          </Link>
          <a href={CONTACT_URL} target="_blank" rel="noreferrer" className={SECONDARY_LINK}>
            <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
            Задать вопрос
          </a>
        </div>

        <Card className="mt-14">
          <div className="max-w-[760px] px-5 py-6 sm:px-7">
            <Eyebrow>Как подключить</Eyebrow>
            <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
              Заявка, счёт и запуск
            </h2>
            <p className="mt-3 max-w-[68ch] text-small text-agentos-muted">
              Напишите в Telegram: обсудим уровень, зафиксируем состав и цену и выставим счёт.
              После оплаты запускаем внедрение. SMB — сайт и AI-консьерж с заявками в Telegram.
              Agent OS — кастомные агенты, интеграция с CRM и панель управления. Enterprise AI —
              мульти-агентная сеть с HITL, безопасностью и SLA. Криптовалюта (USDT/USDC)
              принимается по счёту, платёж проверяется автоматически.
            </p>
          </div>
        </Card>
      </main>
    </div>
  );
}
