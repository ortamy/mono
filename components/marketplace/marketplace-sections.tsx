import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * Нижняя секция витрины: «как это работает».
 *
 * Лист ожидания удалён вместе со smoke-test-этапом: «Оставить заявку» теперь
 * стоит там, где у товара нет цены — в карточке и в модалке, а не отдельной
 * секцией в конце страницы. Секция остаётся серверной: клиентского JS здесь нет.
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
