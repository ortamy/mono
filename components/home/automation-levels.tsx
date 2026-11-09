import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

import type { MarketplaceLang } from '@/components/marketplace/copy';
import { cn } from '@/lib/utils';

/**
 * «Уровни автоматизации» на главной: Agent OS → агенты → Enterprise.
 *
 * Цены здесь — текущий прайс витрины ($29/мес за Agent OS, агенты от $49/мес),
 * а не старая студийная лестница из data/offers.ts: главная теперь продаёт
 * маркетплейс, и «пилот от $5,000» рядом с шагом «подключите Agent OS за $29»
 * читался бы как два разных продукта. Enterprise остаётся отдельным проектом и
 * ведёт на свою страницу.
 *
 * Раскладка — таблица в волосяных линиях, без теней и стекла: три колонки
 * читаются сверху вниз, действие прижато к нижнему краю (RULES §6.1), а
 * «Старт» выделяет обязательную базу, а не выдуманную популярность.
 */
const COPY = {
  ru: {
    eyebrow: '/ Уровни',
    title: 'Уровни автоматизации',
    lead: 'Начните с подписки и одного агента. Растите до собственного контура — без переделки каталога.',
    note: 'Enterprise — отдельный проект: состав, интеграции и смету фиксируем после разбора задачи.',
    levels: [
      {
        id: 'os',
        target: 'База продукта',
        title: 'Agent OS',
        price: '$29/мес',
        badge: 'Старт',
        features: ['Кабинет и запуск агентов', '1000 кредитов в месяц', 'Покупка агентов в каталоге'],
        cta: 'Подключить',
        href: '/pricing',
        popular: true,
      },
      {
        id: 'agents',
        target: 'Готовые роли',
        title: 'Агенты',
        price: 'от $49/мес',
        features: ['Аудит, продажи, поддержка', 'Тарифы Standard и выше', 'Запуск в кабинете'],
        cta: 'В каталог',
        href: '/agents',
        popular: false,
      },
      {
        id: 'enterprise',
        target: 'Свой контур',
        title: 'Enterprise',
        price: 'Индивидуально',
        features: ['Кастомные агенты', 'Интеграции CRM и 1С', 'SLA и безопасность'],
        cta: 'Обсудить',
        href: '/enterprise',
        popular: false,
      },
    ],
  },
  en: {
    eyebrow: '/ Levels',
    title: 'Levels of automation',
    lead: 'Start with a subscription and one agent. Grow into your own perimeter without rebuilding the catalog.',
    note: 'Enterprise is a separate project: scope, integrations and the estimate are fixed after a task review.',
    levels: [
      {
        id: 'os',
        target: 'Product base',
        title: 'Agent OS',
        price: '$29/mo',
        badge: 'Start',
        features: ['Dashboard and agent launches', '1,000 credits per month', 'Buy agents in the catalog'],
        cta: 'Connect',
        href: '/en/pricing',
        popular: true,
      },
      {
        id: 'agents',
        target: 'Ready-made roles',
        title: 'Agents',
        price: 'from $49/mo',
        features: ['Audit, sales, support', 'Standard plans and up', 'Launch in the dashboard'],
        cta: 'Browse catalog',
        href: '/en/agents',
        popular: false,
      },
      {
        id: 'enterprise',
        target: 'Own perimeter',
        title: 'Enterprise',
        price: 'Custom',
        features: ['Custom agents', 'CRM and 1C integrations', 'SLA and security'],
        cta: 'Discuss',
        href: '/en/enterprise',
        popular: false,
      },
    ],
  },
} as const;

export default function AutomationLevels({ lang }: { lang: MarketplaceLang }) {
  const copy = COPY[lang];

  return (
    <section id="levels" aria-labelledby="levels-title" className="scroll-mt-20 border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.eyebrow}</p>

        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="levels-title"
            className="max-w-[620px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h2-lg"
          >
            {copy.title}
          </h2>
          <p className="max-w-[420px] text-body leading-[1.65] text-agentos-muted">{copy.lead}</p>
        </div>

        <div className="mt-10 grid gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line lg:grid-cols-3">
          {copy.levels.map((level) => (
            <article
              key={level.id}
              className={cn('flex h-full flex-col p-6 sm:p-7', level.popular ? 'bg-agentos-bg' : 'bg-agentos-card')}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-eyebrow uppercase text-agentos-subtle">{level.target}</p>
                {'badge' in level && level.badge ? (
                  <span className="rounded-control bg-agentos-ink px-2 py-0.5 text-meta font-medium uppercase tracking-[0.08em] text-agentos-inverseInk">
                    {level.badge}
                  </span>
                ) : null}
              </div>

              <h3 className="mt-4 text-h3 text-agentos-ink">{level.title}</h3>
              <p className="mt-1 text-h3 font-semibold tabular-nums text-agentos-ink">{level.price}</p>

              <ul className="mt-6 space-y-2.5">
                {level.features.map((feature) => (
                  <li key={feature} className="flex gap-2.5 text-small leading-[1.55] text-agentos-muted">
                    <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-8">
                <Link
                  href={level.href}
                  className={cn(
                    'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control text-ui font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                    level.popular
                      ? 'bg-agentos-ink text-agentos-inverseInk hover:bg-agentos-graphite'
                      : 'border border-agentos-line bg-agentos-card text-agentos-ink hover:bg-agentos-soft',
                  )}
                >
                  {level.cta}
                  <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>

        <p className="mt-6 max-w-[720px] text-caption leading-[1.6] text-agentos-subtle">{copy.note}</p>
      </div>
    </section>
  );
}
