import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowRight, Check, MessageSquare } from 'lucide-react';

import { OsPurchaseCard } from '@/components/pricing/os-purchase-card';
import { AgentOpsPlans } from '@/components/pricing/agentops-plans';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import type { MarketplaceLang } from '@/components/marketplace/copy';

/**
 * Единый контент /pricing и /en/pricing.
 *
 * После Большого взрыва страница продаёт не студию и не high-ticket внедрение,
 * а Agent OS: $29/мес, 1000 общих кредитов и покупку готовых агентов. Поэтому
 * здесь три блока: сама подписка, что входит и как купить агента. Внедрение
 * осталось одной строкой для Enterprise — без прайса и pressure.
 *
 * Компонент серверный; клиентский только `OsPurchaseCard` (checkout).
 */
const COPY = {
  ru: {
    eyebrow: 'Тарифы',
    title: 'Agent OS и готовые агенты',
    lead: 'Одна подписка открывает кабинет, 1000 кредитов и покупку агентов. Агенты — от $49/мес, оплата за доступ, а не за место.',
    includedTitle: 'Что входит',
    included: [
      { title: 'Кабинет', text: 'Все купленные агенты, сроки доступа и запуск в одном месте.' },
      { title: '1000 кредитов', text: 'Общий пул на месяц: один счётчик на все агенты.' },
      { title: 'Покупка агентов', text: 'Каталог с ценами и тарифами, оплата картой или криптой.' },
      { title: 'Результат', text: 'Запуск, прогресс и артефакты — без переписки с менеджером.' },
    ],
    agentsTitle: 'Агенты',
    agentsLead: 'Готовые роли для аудита, продаж, поддержки и контента. Цена и лимиты — на карточке.',
    agentsCta: 'В каталог',
    faqTitle: 'Частые вопросы',
    faq: [
      {
        q: 'Как это работает?',
        a: 'Подключите Agent OS за $29/мес, выберите агента и оплатите доступ. После оплаты агент появится в кабинете — запускайте его из карточки.',
      },
      {
        q: 'Что входит в Agent OS?',
        a: 'Кабинет, 1000 общих кредитов в месяц и доступ к купленным агентам. Один пул кредитов на все агенты, без отдельных счётчиков.',
      },
      {
        q: 'Можно ли купить агента без подписки?',
        a: 'Нет. Agent OS — обязательная база: она открывает кабинет, запуск и покупку агентов.',
      },
      {
        q: 'Что будет после оплаты?',
        a: 'Доступ выдаётся автоматически после подтверждения платежа. Ссылка на кабинет и агент появятся сразу — ждать менеджера не нужно.',
      },
    ],
    enterpriseTitle: 'Нужно внедрение под ключ?',
    enterpriseText: 'Интеграция с CRM, кастомные агенты и SLA — отдельный проект. Напишите, обсудим состав и смету.',
    enterpriseCta: 'Обсудить',
    partnerEyebrow: 'Партнёрам',
    partnerTitle: 'Зарабатывайте на AEO',
    partnerText:
      'Продавайте отчёты своим клиентам под своим брендом. Партнёрская программа: 20% с каждой продажи.',
    partnerCta: 'Стать партнёром',
    partnerHref: '/partners',
    catalogHref: '/agents',
    contactUrl: 'https://t.me/mono_supporty',
  },
  en: {
    eyebrow: 'Pricing',
    title: 'Agent OS and ready-made agents',
    lead: 'One subscription unlocks the dashboard, 1000 credits and agent purchases. Agents start at $49/mo — you pay for access, not a seat.',
    includedTitle: 'What is included',
    included: [
      { title: 'Dashboard', text: 'Every purchased agent, access period and launch in one place.' },
      { title: '1000 credits', text: 'One shared monthly pool for every agent, not separate counters.' },
      { title: 'Agent purchases', text: 'A catalog with prices and plans, paid by card or crypto.' },
      { title: 'Results', text: 'Launch, progress and artifacts without waiting for a manager.' },
    ],
    agentsTitle: 'Agents',
    agentsLead: 'Ready-made roles for audit, sales, support and content. Price and limits live on each card.',
    agentsCta: 'Browse catalog',
    faqTitle: 'Common questions',
    faq: [
      {
        q: 'How does it work?',
        a: 'Connect Agent OS for $29/mo, pick an agent and pay for access. After payment the agent appears in your dashboard — launch it from its card.',
      },
      {
        q: 'What is included in Agent OS?',
        a: 'The dashboard, 1000 shared credits per month and access to purchased agents. One credit pool for every agent, no separate counters.',
      },
      {
        q: 'Can I buy an agent without a subscription?',
        a: 'No. Agent OS is the mandatory base: it unlocks the dashboard, launches and agent purchases.',
      },
      {
        q: 'What happens after payment?',
        a: 'Access is granted automatically once the payment is confirmed. The dashboard and the agent appear immediately — no manager required.',
      },
    ],
    enterpriseTitle: 'Need a turnkey implementation?',
    enterpriseText: 'CRM integration, custom agents and an SLA are a separate project. Write to us to scope it.',
    enterpriseCta: 'Discuss',
    partnerEyebrow: 'For agencies',
    partnerTitle: 'Earn on AEO',
    partnerText:
      'Sell reports to your clients under your own brand. Partner programme: 20% of every sale.',
    partnerCta: 'Join partners',
    partnerHref: '/en/partners',
    catalogHref: '/en/agents',
    contactUrl: 'https://t.me/mono_supporty',
  },
} as const;

export function AgentOsPricing({ lang }: { lang: MarketplaceLang }) {
  const copy = COPY[lang];

  return (
    <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-10 sm:px-8 sm:py-14">
      <div className="mx-auto max-w-[680px] text-center">
        <Eyebrow>{copy.eyebrow}</Eyebrow>
        <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-[-1.2px] text-agentos-ink sm:text-[40px]">
          {copy.title}
        </h1>
        <p className="mt-4 text-[15px] leading-[1.65] text-agentos-muted">{copy.lead}</p>
      </div>

      <Suspense
        fallback={
          <div className="mt-10 h-[190px] rounded-agentos border border-agentos-line bg-agentos-card" />
        }
      >
        <OsPurchaseCard />
      </Suspense>

      {/* AgentOps — отдельная подписка: показываем сразу после Agent OS, чтобы
          API-провайдер не искал её в каталоге агентов. */}
      <AgentOpsPlans lang={lang} />

      {/* Партнёрский блок — сразу под тарифом: агентство видит, как продавать
          отчёты под своим брендом, до того как уйдёт в каталог агентов. */}
      <section
        aria-labelledby="partner-program-title"
        className="mt-6 rounded-agentos border border-agentos-line bg-agentos-soft px-5 py-6 sm:px-7"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-eyebrow uppercase text-agentos-subtle">{copy.partnerEyebrow}</p>
            <h2 id="partner-program-title" className="mt-2 text-h3 text-agentos-ink">
              {copy.partnerTitle}
            </h2>
            <p className="mt-2 max-w-[620px] text-small text-agentos-muted">{copy.partnerText}</p>
          </div>
          <Link
            href={copy.partnerHref}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-soft"
          >
            {copy.partnerCta}
            <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section aria-labelledby="included-title" className="mt-14">
        <h2 id="included-title" className="text-h3 text-agentos-ink">
          {copy.includedTitle}
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {copy.included.map((item) => (
            <div key={item.title} className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
              <p className="flex items-center gap-2 text-small font-medium text-agentos-ink">
                <Check size={14} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                {item.title}
              </p>
              <p className="mt-2 text-small leading-[1.6] text-agentos-muted">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="agents-title" className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="agents-title" className="text-h3 text-agentos-ink">
              {copy.agentsTitle}
            </h2>
            <p className="mt-2 max-w-[620px] text-small text-agentos-muted">{copy.agentsLead}</p>
          </div>
          <Link
            href={copy.catalogHref}
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            {copy.agentsCta}
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section aria-labelledby="pricing-faq-title" className="mt-12">
        <h2 id="pricing-faq-title" className="text-h3 text-agentos-ink">
          {copy.faqTitle}
        </h2>
        <div className="mt-4 divide-y divide-agentos-line rounded-agentos border border-agentos-line bg-agentos-card">
          {copy.faq.map((item) => (
            <details key={item.q} className="group px-4 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-small font-medium text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 [&::-webkit-details-marker]:hidden">
                {item.q}
                <span
                  aria-hidden="true"
                  className="text-h3 leading-none text-agentos-muted transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-2 max-w-[760px] text-small leading-[1.65] text-agentos-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <Card className="mt-12">
        <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div className="max-w-[620px]">
            <h2 className="text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
              {copy.enterpriseTitle}
            </h2>
            <p className="mt-2 text-[13px] leading-[1.65] text-agentos-muted">{copy.enterpriseText}</p>
          </div>
          <a
            href={copy.contactUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite"
          >
            <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.enterpriseCta}
          </a>
        </div>
      </Card>
    </main>
  );
}
