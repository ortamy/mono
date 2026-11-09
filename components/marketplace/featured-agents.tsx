'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import ProductIcon from '@/components/marketplace/product-icon';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { CatalogProductDto, CatalogResponse } from '@/lib/marketplace/api-types';
import { formatUsd, lowestPrice } from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';

/**
 * Секция «Топовые агенты»: витрина каталога на главной и короткая полка из
 * шести карточек там, где нужен расширенный блок.
 *
 * Данные — из публичного API каталога (`GET /api/marketplace/catalog`), а не из
 * seed: витрина не должна показывать товар, который сервер уже не продаёт.
 * Порядок: сперва `featured`, затем остальные; дубли по id убираются — раньше
 * featured-товар приходил в списке дважды и занимал слот обычного.
 *
 * Карточка ведёт на детальную страницу агента (`/agents/<slug>`), а не просто
 * на якорь каталога: покупателю нужны тарифы и лимиты, а не ещё одна прокрутка
 * списка. Нижняя ссылка ведёт на полный каталог с фильтрами и поиском.
 *
 * Почему клиентский компонент, а не серверный: каталог читается витриной на
 * клиенте, и второй путь к тем же данным (серверный `listCatalog` в лендинге)
 * дал бы две точки правды и лишнюю зависимость главной от Supabase.
 *
 * Секция не стеклянная: на экране главной уже есть стеклянная панель hero, а
 * бюджет стекла — одно поле на экран (docs/ui/GLASS.md). Ошибка сети скрывает
 * секцию целиком: лендинг не должен показывать пустую полку.
 */

/** Убирает повторный товар: featured попадает в начало, затем весь список. */
function dedupeById(products: CatalogProductDto[]): CatalogProductDto[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (seen.has(product.id)) return false;
    seen.add(product.id);
    return true;
  });
}

export default function FeaturedAgents({
  lang,
  limit = 3,
  showCta = true,
}: {
  lang: MarketplaceLang;
  limit?: 3 | 6;
  showCta?: boolean;
}) {
  const copy = marketplaceCopy(lang);
  const [products, setProducts] = useState<CatalogProductDto[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/marketplace/catalog/', {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
      .then((response) => (response.ok ? (response.json() as Promise<CatalogResponse>) : null))
      .then((payload) => {
        if (!payload?.ok || !Array.isArray(payload.products)) return;
        setProducts(payload.products);
      })
      .catch(() => null)
      .finally(() => setReady(true));

    return () => controller.abort();
  }, []);

  const top = dedupeById([...products.filter((product) => product.featured), ...products]).slice(0, limit);
  const storeHref = lang === 'en' ? '/en/agents' : '/agents';
  const detailHref = (slug: string) => `${lang === 'en' ? '/en' : ''}/agents/${slug}`;

  if (!ready) {
    return (
      <section aria-label={copy.landing.title} className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-hidden="true">
            {Array.from({ length: limit }).map((_, index) => (
              <div
                key={index}
                className="h-[188px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
              />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (top.length === 0) return null;

  return (
    <section aria-labelledby="featured-agents-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
              {copy.landing.eyebrow}
            </p>
            <h2
              id="featured-agents-title"
              className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
            >
              {copy.landing.title}
            </h2>
          </div>
          <p className="max-w-[420px] text-[15px] leading-[1.65] text-agentos-muted">
            {copy.landing.lead}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {top.map((product) => {
            const price = lowestPrice(product);
            const hasPrice = price !== null;
            const text = product.copy[lang] ?? product.copy.ru;

            return (
              <article
                key={product.id}
                className={cn(
                  'relative flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5',
                  'transition-transform duration-150 ease-out',
                  'hover:-translate-y-0.5 hover:border-agentos-ink',
                  'focus-within:ring-2 focus-within:ring-agentos-ink/30 focus-within:ring-offset-2 focus-within:ring-offset-agentos-bg',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <ProductIcon icon={product.icon} category={product.category} size={18} />
                  </span>
                  <span className="rounded-control border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] text-agentos-graphite">
                    {copy.catalog.categories[product.category] ?? product.category}
                  </span>
                </div>

                <h3 className="mt-4 text-[16px] font-semibold leading-snug text-agentos-ink">
                  {text.name}
                </h3>
                <p className="mt-2 line-clamp-2 text-[13px] leading-[1.55] text-agentos-muted">
                  {text.summary}
                </p>

                <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                  <span className="text-[14px] font-medium tabular-nums text-agentos-ink">
                    {hasPrice ? `${copy.card.from} ${formatUsd(price)}` : copy.card.onRequest}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[13px] text-agentos-muted">
                    {copy.card.more}
                    <ArrowRight size={13} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                </div>

                <Link
                  href={detailHref(product.slug)}
                  className="absolute inset-0 rounded-agentos focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                  aria-label={copy.card.open(text.name)}
                />
              </article>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-[560px] text-[12px] leading-[1.5] text-agentos-subtle">{copy.landing.note}</p>
          {showCta && (
            <Link
              href={storeHref}
              className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {copy.landing.cta}
              <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
