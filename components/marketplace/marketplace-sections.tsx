import { Check } from 'lucide-react';

import WaitlistForm from '@/components/marketplace/waitlist-form';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * Нижние секции витрины: «как это работает» и лист ожидания.
 *
 * Остались от лендинга smoke-test (он заменён настоящим каталогом), потому что
 * каталог пока закрыт по приглашениям: пустой магазин должен объяснять, что
 * делать дальше, а не заканчиваться тупиком. Обе секции серверные — клиентский
 * JS здесь только у формы (components/marketplace/waitlist-form.tsx).
 *
 * `#waitlist` — якорь, на который ведёт hero и пустое состояние каталога.
 */
export function MarketplaceSteps({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);

  return (
    <section className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-eyebrow uppercase text-agentos-faint">{copy.steps.eyebrow}</p>
            <h2 className="mt-3 text-h2 text-agentos-ink">{copy.steps.title}</h2>
          </div>
          <p className="max-w-[360px] text-small text-agentos-muted">{copy.steps.lead}</p>
        </div>

        <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
          {copy.steps.items.map((step) => (
            <li key={step.num} className="border-t border-agentos-line pt-6">
              <span className="text-metric tabular-nums text-agentos-faint">{step.num}</span>
              <h3 className="mt-4 text-h3 text-agentos-ink">{step.title}</h3>
              <p className="mt-2 text-small text-agentos-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function MarketplaceWaitlist({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);

  return (
    <section id="waitlist" className="scroll-mt-24 bg-agentos-card">
      <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-14">
        <div>
          <p className="text-eyebrow uppercase text-agentos-faint">{copy.waitlist.eyebrow}</p>
          <h2 className="mt-3 text-h2 text-agentos-ink">{copy.waitlist.title}</h2>
          <p className="mt-4 max-w-[460px] text-body text-agentos-muted">{copy.waitlist.lead}</p>

          <ul className="mt-8 space-y-3 border-t border-agentos-line pt-6">
            {copy.waitlist.points.map((point) => (
              <li key={point} className="flex gap-2.5 text-small text-agentos-muted">
                <Check
                  size={14}
                  strokeWidth={2.2}
                  className="mt-0.5 shrink-0 text-agentos-ink"
                  aria-hidden="true"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <p className="mt-6 max-w-[420px] text-caption text-agentos-subtle">{copy.waitlist.note}</p>
        </div>

        <div className="rounded-agentos border border-agentos-line bg-agentos-bg p-6 sm:p-8">
          <WaitlistForm lang={lang} />
        </div>
      </div>
    </section>
  );
}
