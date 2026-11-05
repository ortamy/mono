import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import PricingLadder from '@/components/solutions/pricing-ladder';
import type { HubLang, SegmentId } from './copy';
import { hubContactHref, segmentCopy } from './copy';

/**
 * Раскладка сегментного хаба: /for-mid-market и /for-enterprise.
 *
 * Одна страница на два маршрута: отличается только словарь (components/
 * segment-hub/copy.ts), поэтому RU и EN копии и два сегмента не разъезжаются по
 * структуре. Продукты — карточки-ссылки на живые лендинги, цены — из общей
 * лестницы (PricingLadder), чтобы хаб не завёл четвёртый прайс.
 *
 * Дизайн-правила (docs/ui/RULES.md): только токены `agentos.*`, размеры — роли
 * (`text-meta`/`text-small`/`text-h2-lg`), а не arbitrary-классы; глубина —
 * линией и поверхностью, без градиентов и свечений. Новых `text-[…]`,
 * `tracking-[…]` и HEX здесь быть не должно: их считает npm run check:design.
 *
 * `PricingLadder` рендерится без `onHub`, поэтому SMB-карточка ведёт на
 * /for-small-business, а не на несуществующий якорь #offer.
 */
export default function SegmentHub({ segment, lang }: { segment: SegmentId; lang: HubLang }) {
  const copy = segmentCopy(segment, lang);

  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
      <header>
        <p className="text-eyebrow uppercase text-agentos-faint">{copy.eyebrow}</p>
        <h1 className="mt-4 text-h2-lg text-agentos-ink">{copy.title}</h1>
        <p className="mt-5 max-w-[720px] text-lead text-agentos-muted">{copy.lead}</p>
      </header>

      <section
        aria-labelledby="hub-products-title"
        className="mt-14 border-t border-agentos-line pt-10"
      >
        <p className="text-eyebrow uppercase text-agentos-faint">{copy.products.label}</p>
        <h2 id="hub-products-title" className="mt-3 text-h3-lg text-agentos-ink">
          {copy.products.title}
        </h2>
        <p className="mt-3 max-w-[720px] text-body text-agentos-muted">{copy.products.lead}</p>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {copy.products.items.map((item) => (
            <article
              // Ключ — название, а не href: с 2026-11-05 две услуги консалтинга
              // ведут на одну форму заявки (/contact), и key=href давал бы
              // дубли ключей в одной сетке. Названия внутри хаба уникальны.
              key={item.title}
              className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-h3 text-agentos-ink">{item.title}</h3>
                {item.badge ? (
                  <span className="shrink-0 rounded-control border border-agentos-line px-2 py-1 text-meta uppercase text-agentos-faint">
                    {item.badge}
                  </span>
                ) : null}
              </div>

              <p className="mt-3 flex-1 text-small text-agentos-muted">{item.description}</p>

              <Link
                href={hubContactHref(item.href, segment)}
                className="mt-6 inline-flex h-11 items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {item.cta}
                <ArrowRight size={14} strokeWidth={1.6} aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="hub-ladder-title" className="mt-14 border-t border-agentos-line pt-10">
        <p className="text-eyebrow uppercase text-agentos-faint">{copy.ladder.label}</p>
        <h2 id="hub-ladder-title" className="mt-3 text-h3-lg text-agentos-ink">
          {copy.ladder.title}
        </h2>
        <p className="mt-3 max-w-[720px] text-body text-agentos-muted">{copy.ladder.lead}</p>

        <PricingLadder lang={lang} className="mt-8" />
      </section>

      <section
        aria-labelledby="hub-siblings-title"
        className="mt-14 border-t border-agentos-line pt-10"
      >
        <p className="text-eyebrow uppercase text-agentos-faint">{copy.siblings.label}</p>
        <h2 id="hub-siblings-title" className="mt-3 text-h3-lg text-agentos-ink">
          {copy.siblings.title}
        </h2>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {copy.siblings.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-6 transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <span className="flex items-center justify-between gap-3">
                <span className="text-h3 text-agentos-ink">{item.label}</span>
                <ArrowRight
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="shrink-0 text-agentos-muted transition-transform group-hover:translate-x-0.5"
                />
              </span>
              <span className="mt-3 text-small text-agentos-muted">{item.description}</span>
            </Link>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="hub-cta-title"
        className="mt-14 flex flex-col gap-5 rounded-agentos border border-agentos-line bg-agentos-card p-8 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="max-w-[560px]">
          <h2 id="hub-cta-title" className="text-h3-lg text-agentos-ink">
            {copy.finalCta.title}
          </h2>
          <p className="mt-3 text-small text-agentos-muted">{copy.finalCta.text}</p>
        </div>

        <Link
          href={hubContactHref(copy.finalCta.href, segment)}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          {copy.finalCta.cta}
          <ArrowRight size={15} strokeWidth={1.6} aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
