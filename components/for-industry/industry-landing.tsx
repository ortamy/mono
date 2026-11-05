import Link from 'next/link';
import { ArrowRight, Check, Plus } from 'lucide-react';

import type { IndustryOffer } from '@/data/industry-offers';

/**
 * Тело коммерческого отраслевого лендинга (/for-dental, /for-legal, /for-hotels).
 *
 * Один компонент на три страницы: отличается только словарь (data/industry-offers.ts).
 * Сценарий ультра-минималистичный, как у /ai-search: первый экран — H1, подзаголовок
 * и одно действие по центру; ниже — цена и FAQ. Никаких блоков «о нас» и
 * каруселей: страница должна за один экран объяснить оффер и снять возражения.
 *
 * Страница сама отвечает за хром и landmark'и (SiteHeader / SiteFooter / <main>),
 * поэтому здесь нет ни того, ни другого — как у components/lead-gen/landing.tsx.
 *
 * Цвета — только agentos-токены, кегли — только роли из tailwind.config.ts
 * (docs/ui/RULES.md §2–3): страница одинаково работает в светлой и тёмной теме,
 * а ratchet-гейт дизайн-шкалы не растёт.
 */

/** Основная кнопка: белая подпись на ink-заливке через inverseInk. */
const PRIMARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/** Надзаголовок секции: роль eyebrow уже содержит трекинг и кегль. */
const EYEBROW = 'text-eyebrow uppercase text-agentos-muted';

export default function IndustryLanding({ offer }: { offer: IndustryOffer }) {
  return (
    <>
      {/* HERO: одна мысль, одно действие. Сетка на фоне — волосяные линии по
          токену --mono-grid, гаснущие к краям маской: глубина линией, а не
          градиентом (docs/ui/TOKENS.md §6). */}
      <section className="relative isolate overflow-hidden border-b border-agentos-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--mono-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--mono-grid)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_38%,black,transparent_100%)]"
        />

        <div className="mx-auto flex max-w-[880px] flex-col items-center px-5 pb-16 pt-20 text-center sm:px-8 sm:pb-20 sm:pt-24 lg:pt-28">
          <p className={EYEBROW}>{offer.hero.eyebrow}</p>

          <h1 className="mt-4 max-w-[800px] text-balance text-h2-lg font-semibold text-agentos-ink sm:text-h1 lg:text-display">
            {offer.hero.title}
          </h1>

          <p className="mt-5 max-w-[600px] text-balance text-body-lg text-agentos-muted sm:text-lead">
            {offer.hero.lead}
          </p>

          <Link href={offer.cta.href} className={`mt-9 ${PRIMARY_CTA}`}>
            {offer.cta.label}
            <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* ЦЕНА: ровно два платежа — setup и подписка. Карточка центрирована и
          ограничена по ширине: цифры читаются как один оффер, а не прайс. */}
      <section id="pricing" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[880px] px-5 py-14 sm:px-8 sm:py-20">
          <p className={`text-center ${EYEBROW}`}>Стоимость</p>

          <div className="mx-auto mt-6 max-w-[720px] rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-small text-agentos-muted">Внедрение</p>
                <p className="mt-1 text-h2 font-semibold tabular-nums text-agentos-ink">
                  {offer.pricing.setup}
                </p>
                <p className="mt-1 text-caption text-agentos-subtle">{offer.pricing.setupNote}</p>
              </div>

              <div className="border-t border-agentos-line pt-5 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <p className="text-small text-agentos-muted">Подписка</p>
                <p className="mt-1 text-h2 font-semibold tabular-nums text-agentos-ink">
                  {offer.pricing.monthly}
                </p>
                <p className="mt-1 text-caption text-agentos-subtle">{offer.pricing.monthlyNote}</p>
              </div>
            </div>

            <ul className="mt-6 flex flex-col gap-3 border-t border-agentos-line pt-6">
              {offer.pricing.features.map((feature) => (
                <li key={feature} className="flex gap-2.5 text-small text-agentos-muted">
                  <Check
                    size={14}
                    strokeWidth={2}
                    className="mt-0.5 shrink-0 text-agentos-ink"
                    aria-hidden="true"
                  />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-col gap-4 border-t border-agentos-line pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-[420px] text-caption text-agentos-subtle">
                {offer.pricing.footnote}
              </p>
              <Link href={offer.cta.href} className={`${PRIMARY_CTA} w-full sm:w-auto`}>
                {offer.cta.label}
                <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ: <details> без JavaScript — вопросы остаются в серверном HTML и
          индексируются; те же пары уходят в FAQPage JSON-LD со страницы. */}
      <section id="faq" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[880px] px-5 py-14 sm:px-8 sm:py-20">
          <p className={EYEBROW}>FAQ</p>
          <h2 className="mt-3 text-h2-lg font-semibold text-agentos-ink">Частые вопросы</h2>

          <div className="mt-8 border-t border-agentos-line">
            {offer.faq.map((item) => (
              <details key={item.q} className="group border-b border-agentos-line py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[2px] text-body font-medium text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <Plus
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-agentos-subtle transition-transform duration-200 group-open:rotate-45"
                  />
                </summary>
                <p className="mt-3 max-w-[680px] text-small text-agentos-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
