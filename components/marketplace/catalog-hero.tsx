import { ArrowRight, ArrowUpRight, Search } from 'lucide-react';

import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * Hero витрины агентов.
 *
 * Слева — позиционирование и два действия (каталог и лист ожидания), справа —
 * единственное стеклянное поле на экране (docs/ui/GLASS.md: бюджет 90/9/1,
 * одно поле на экран). Панель показывает, ЧТО откроется: поиск, строки
 * каталога и статус доступа, а не абстрактную иллюстрацию.
 *
 * Серверный компонент: данные каталога живут в `CatalogBrowser`, поэтому hero
 * не тянет API и не мигает при загрузке. `#catalog` и `#waitlist` — якоря для
 * кнопок; они же сохраняются в ссылках из меню.
 */
export default function CatalogHero({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang);

  return (
    <section className="border-b border-agentos-line">
      <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-caption text-agentos-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
            {copy.hero.badge}
          </span>

          <h1 className="mt-7 text-balance text-h1 text-agentos-ink">
            {copy.catalog.title}{' '}
            <span className="block text-agentos-muted">{copy.catalog.titleMuted}</span>
          </h1>

          <p className="mt-6 max-w-[540px] text-body-lg text-agentos-muted">{copy.catalog.lead}</p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a
              href="#catalog"
              className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-ui font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {copy.hero.secondary}
              <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
            </a>
            <a
              href="#waitlist"
              className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {copy.hero.primary}
            </a>
          </div>

          <p className="mt-6 text-caption text-agentos-subtle">{copy.hero.note}</p>
        </div>

        {/* Единственное стеклянное поле экрана: панель каталога. */}
        <div className="glass-panel rounded-agentos">
          <div className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4">
            <span className="text-eyebrow uppercase text-agentos-subtle">
              {copy.hero.mock.label}
            </span>
            <span className="rounded-control border border-agentos-line bg-agentos-bg px-2 py-1 font-mono text-meta uppercase text-agentos-muted">
              {copy.hero.mock.status}
            </span>
          </div>

          <div className="border-b border-agentos-line px-4 py-3">
            <div className="flex h-9 items-center gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3 text-caption text-agentos-faint">
              <Search size={13} strokeWidth={1.8} aria-hidden="true" />
              {copy.hero.mock.search}
            </div>
          </div>

          <ul className="divide-y divide-agentos-line">
            {copy.agents.cards.map((card) => (
              <li key={card.name} className="flex items-center gap-3 px-5 py-4">
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                  <ArrowUpRight size={16} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ui font-medium text-agentos-ink">
                    {card.name}
                  </span>
                  <span className="mt-0.5 block text-meta text-agentos-muted">{card.category}</span>
                </span>
                {card.status ? (
                  <span className="whitespace-nowrap rounded-control border border-agentos-line px-1.5 py-0.5 font-mono text-meta uppercase text-agentos-subtle">
                    {card.status}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-3 border-t border-agentos-line px-5 py-4">
            <span className="text-meta text-agentos-muted">{copy.hero.mock.footer}</span>
            <ArrowUpRight size={14} strokeWidth={1.6} className="text-agentos-faint" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  );
}
