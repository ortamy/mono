import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * «Уровни автоматизации» — три продукта студии в одной сетке.
 *
 * Главная до этого продавала студию целиком, и клиенту приходилось самому
 * догадываться, что ему нужно: сайт с консьержем, Agent OS или enterprise-
 * контур. Здесь три готовых входа (SMB → Mid-Market → Enterprise) с ценой и
 * составом, чтобы человек мог выбрать уровень сам, без звонка менеджера.
 *
 * Блок стоит сразу после «AI-консьержа» и перед «Словом основателя»: сначала
 * продукт, потом упаковка продуктов в уровни, потом доверие и финальный CTA.
 *
 * Server Component: состояния и обработчиков нет, все три ссылки ведут на
 * существующие страницы, поэтому блок целиком попадает в SSR-HTML (важно для
 * статического экспорта и SEO). Тексты RU/EN лежат в одном словаре `COPY` —
 * по образцу FounderBlock и HighTicketBlock: язык переключается пропом, а не
 * отдельной копией компонента, чтобы версии не разъезжались.
 *
 * Стрелка в CTA — `ArrowRight` из lucide-react, а не символ «→»: по
 * docs/ui/RULES.md §5 иконки в UI только из lucide. Сами подписи CTA («Внедрить
 * Agent OS», «Записаться на Discovery») — утверждённые офферные строки, поэтому
 * как и у кампанийных CTA они выводятся переменной.
 *
 * Цвета — только токены `agentos.*`: в светлой теме карточка белая на #fafafa,
 * в тёмной — тёмная на почти чёрном, а акцент у «Популярного» даёт
 * `border-agentos-ink` + полоса-бейдж, а не новый цвет.
 */

type TierId = 'smb' | 'mid' | 'enterprise';

type Tier = {
  id: TierId;
  /** Кому продаём: «Малый бизнес (SMB)» и т. д. */
  target: string;
  title: string;
  /** Цена одной строкой: setup + подписка, как в оффере. */
  price: string;
  features: readonly string[];
  cta: string;
  href: string;
  /** Средняя карточка: рамка темнее и полоса «Популярный» сверху. */
  popular?: boolean;
};

type TierCopy = {
  eyebrow: string;
  title: string;
  lead: string;
  popular: string;
  tiers: readonly Tier[];
};

/**
 * Словарь обоих языков. Ссылки тоже здесь: у /en-страницы нет отдельного
 * `switchLocalePath`, поэтому CTA сразу ведёт на английский дубль страницы
 * (/en/agent-os, /en/enterprise), а не на русскую версию.
 */
const COPY: Record<'ru' | 'en', TierCopy> = {
  ru: {
    eyebrow: '/ Продукты',
    title: 'Выберите уровень автоматизации',
    lead: 'От готового сайта с консьержем до полноценной операционной системы для корпорации.',
    popular: 'Популярный',
    tiers: [
      {
        id: 'smb',
        target: 'Малый бизнес (SMB)',
        title: 'Lead Gen System',
        price: '$1,000 setup + $100/mo',
        features: ['Сайт под ключ', 'AI-консьерж 24/7', 'Заявки в Telegram'],
        cta: 'Запустить систему',
        href: '/system',
      },
      {
        id: 'mid',
        target: 'Средний бизнес (Mid-Market)',
        title: 'Agent OS',
        price: 'от $5,000 + $500/mo',
        features: ['Кастомные агенты (Sales, Support)', 'Интеграция с CRM (Bitrix, Altegio)', 'Панель управления (Control Plane)'],
        cta: 'Внедрить Agent OS',
        href: '/agent-os',
        popular: true,
      },
      {
        id: 'enterprise',
        target: 'Крупный бизнес (Enterprise)',
        title: 'Enterprise AI',
        price: 'от $100,000',
        features: ['Мульти-агентная сеть', 'HITL & Безопасность (RLS)', 'Выделенная поддержка (SLA)'],
        cta: 'Записаться на Discovery',
        href: '/enterprise',
      },
    ],
  },
  en: {
    eyebrow: '/ Products',
    title: 'Choose your level of automation',
    lead: 'From a turnkey website with a concierge to a full operating system for the enterprise.',
    popular: 'Popular',
    tiers: [
      {
        id: 'smb',
        target: 'Small business (SMB)',
        title: 'Lead Gen System',
        price: '$1,000 setup + $100/mo',
        features: ['Turnkey website', 'AI concierge 24/7', 'Leads to Telegram'],
        cta: 'Launch the system',
        href: '/en/system',
      },
      {
        id: 'mid',
        target: 'Mid-market',
        title: 'Agent OS',
        price: 'from $5,000 + $500/mo',
        features: ['Custom agents (Sales, Support)', 'CRM integration (Bitrix, Altegio)', 'Control Plane dashboard'],
        cta: 'Deploy Agent OS',
        href: '/en/agent-os',
        popular: true,
      },
      {
        id: 'enterprise',
        target: 'Large business (Enterprise)',
        title: 'Enterprise AI',
        price: 'from $100,000',
        features: ['Multi-agent network', 'HITL & security (RLS)', 'Dedicated support (SLA)'],
        cta: 'Book a Discovery',
        href: '/en/enterprise',
      },
    ],
  },
};

interface ProductTiersProps {
  /** Язык блока: RU-страница не передаёт проп и получает русский текст. */
  lang?: 'ru' | 'en';
}

export default function ProductTiers({ lang = 'ru' }: ProductTiersProps) {
  const copy = COPY[lang === 'en' ? 'en' : 'ru'];

  return (
    <section id="tiers" aria-labelledby="tiers-title" className="scroll-mt-20 border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">{copy.eyebrow}</p>
        <h2
          id="tiers-title"
          className="mt-4 max-w-[760px] text-balance text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
        >
          {copy.title}
        </h2>
        <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">{copy.lead}</p>

        {/* 3 колонки только с lg: до этого карточки стоят друг под другом, и
            длинные подписи CTA не ломают узкую колонку на планшете. */}
        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {copy.tiers.map((tier) => (
            <article
              key={tier.id}
              className={cn(
                'flex h-full flex-col overflow-hidden rounded-agentos border bg-agentos-card',
                tier.popular ? 'border-agentos-ink' : 'border-agentos-line',
              )}
            >
              {tier.popular && (
                <p className="border-b border-agentos-line bg-agentos-soft px-6 py-2 text-center text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-ink">
                  {copy.popular}
                </p>
              )}

              <div className="flex flex-1 flex-col p-6 sm:p-7">
                <p className="text-[11px] uppercase tracking-[0.08em] text-agentos-subtle">{tier.target}</p>

                <h3 className="mt-4 text-[18px] font-semibold tracking-[-0.5px] text-agentos-ink">{tier.title}</h3>
                <p className="mt-2 text-[20px] font-semibold leading-tight tracking-[-0.6px] text-agentos-ink tabular-nums">
                  {tier.price}
                </p>

                <ul className="mt-6 space-y-3">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-[13px] leading-[1.5] text-agentos-muted">
                      <Check size={14} strokeWidth={2} className="mt-0.5 shrink-0 text-agentos-ink" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href={tier.href}
                  className="mt-auto flex w-full items-center justify-between gap-3 whitespace-nowrap border-t border-agentos-line pt-5 text-[13px] font-medium text-agentos-ink transition-colors hover:text-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <span>{tier.cta}</span>
                  <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
