import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

import { OFFER_LADDER } from '@/data/offers';
import { cn } from '@/lib/utils';

/**
 * «Уровни автоматизации» — три продукта студии в одной сетке.
 *
 * Блок стоит на главной сразу после «AI-консьержа» и перед «Словом основателя»:
 * сначала продукт, потом упаковка продуктов в уровни, потом доверие и финальный
 * CTA. На /for-small-business тот же набор уровней рендерит components/solutions/
 * pricing-ladder.tsx — другая вёрстка, но те же данные.
 *
 * Данные живут в data/offers.ts, а не в этом файле. Раньше прайс был зашит в
 * COPY здесь, и рядом существовали ещё четыре несвязанных прайса — /system,
 * /product, /web, /concierge. Теперь цена, состав и ссылка меняются в одном
 * месте, а расхождение с лендингами ловит tests/solutions.test.mts.
 *
 * Цвета — только токены `agentos.*`: в светлой теме карточка белая на #fafafa,
 * в тёмной — тёмная на почти чёрном, а акцент у «Популярного» даёт
 * `border-agentos-ink` + полоса-бейдж, а не новый цвет. Стрелка — lucide
 * `ArrowRight`, а не символ «→» (docs/ui/RULES.md §5).
 */

interface ProductTiersProps {
  /** Язык блока: RU-страница не передаёт проп и получает русский текст. */
  lang?: 'ru' | 'en';
}

export default function ProductTiers({ lang = 'ru' }: ProductTiersProps) {
  const copy = OFFER_LADDER[lang === 'en' ? 'en' : 'ru'];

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
                <p className="border-b border-agentos-line bg-agentos-soft px-6 py-2 text-center text-meta font-medium uppercase tracking-[0.12em] text-agentos-ink">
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
                  className="mt-auto flex min-h-[44px] w-full items-center justify-between gap-3 whitespace-nowrap border-t border-agentos-line pt-5 text-[13px] font-medium text-agentos-ink transition-colors hover:text-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <span>{tier.cta}</span>
                  <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                </Link>
              </div>
            </article>
          ))}
        </div>

        {/* Сноска отделяет пилот Agent OS от полного внедрения Enterprise:
            без неё две «от $5,000» и «от $100,000» рядом читаются как один
            оффер, а на самом /agent-os это разные покупки. */}
        <p className="mt-6 max-w-[720px] text-[12px] leading-[1.6] text-agentos-subtle">{copy.footnote}</p>
      </div>
    </section>
  );
}
