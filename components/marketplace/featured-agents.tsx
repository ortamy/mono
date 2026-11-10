'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import ProductIcon from '@/components/marketplace/product-icon';
import { BetaBadge } from '@/components/marketplace/beta-badge';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { CatalogProductDto, CatalogResponse } from '@/lib/marketplace/api-types';
import { formatUsd, lowestPrice } from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';

/**
 * Секция «Топовые агенты»: витрина каталога сразу под hero главной.
 *
 * Данные — из публичного API каталога (`GET /api/marketplace/catalog`), а не из
 * seed: витрина не должна показывать товар, который сервер уже не продаёт.
 * Порядок задаётся кураторским списком `slugs` (AEO-аудитор, Agent OS,
 * AX-дизайнер), затем добираются остальные featured-товары и весь каталог,
 * чтобы полка не пустела, если один из кураторских slug снят с продажи.
 * Дубли по id убираются — раньше featured-товар приходил в списке дважды и
 * занимал слот обычного.
 *
 * Карточка ведёт на детальную страницу агента (`/agents/<slug>`), связки — на
 * `/bundles/<slug>`, подписка Agent OS — на `/pricing`: у неё нет страницы
 * агента, и `os-base` не должен открывать 404. Нижняя кнопка ведёт на полный
 * каталог с фильтрами и поиском.
 *
 * Почему клиентский компонент, а не серверный: каталог читается витриной на
 * клиенте, и второй путь к тем же данным (серверный `listCatalog` в лендинге)
 * дал бы две точки правды и лишнюю зависимость главной от Supabase.
 *
 * Секция не стеклянная: на экране главной уже есть стеклянная панель hero, а
 * бюджет стекла — одно поле на экран (docs/ui/GLASS.md). Ошибка сети скрывает
 * секцию целиком: лендинг не должен показывать пустую полку.
 */

/** Кураторский порядок полки на главной: так её видит покупатель. */
const PREFERRED_SLUGS = ['aeo-auditor', 'os-base', 'ax-designer'] as const;

/** Убирает повторный товар: featured попадает в начало, затем весь список. */
function dedupeById(products: CatalogProductDto[]): CatalogProductDto[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (seen.has(product.id)) return false;
    seen.add(product.id);
    return true;
  });
}

/** Ссылка карточки: агент, связка или подписка Agent OS. */
function detailHref(lang: MarketplaceLang, slug: string, kind: CatalogProductDto['kind']): string {
  const base = lang === 'en' ? '/en' : '';
  if (kind === 'bundle') return `${base}/bundles/${slug}`;
  if (kind === 'subscription') return `${base}/pricing`;
  return `${base}/agents/${slug}`;
}

export default function FeaturedAgents({
  lang,
  limit = 3,
  showCta = true,
  slugs = PREFERRED_SLUGS,
  ctaLabel,
  initialProducts,
}: {
  lang: MarketplaceLang;
  limit?: 3 | 6;
  showCta?: boolean;
  /** Кураторский порядок: slug'и, которые должны стоять первыми. */
  slugs?: readonly string[];
  /** Подпись большой кнопки в каталог; по умолчанию — короткая из словаря. */
  ctaLabel?: string;
  /**
   * Каталог, прочитанный на сервере страницей. Тогда карточки есть в сыром
   * HTML (answer engine видит названия и цены без JS), а скелетона на первом
   * экране нет вовсе. Пустой массив — сервер не смог прочитать каталог, и
   * компонент догружает его тем же публичным API.
   */
  initialProducts?: CatalogProductDto[];
}) {
  const copy = marketplaceCopy(lang);
  const seeded = Boolean(initialProducts && initialProducts.length > 0);
  const [products, setProducts] = useState<CatalogProductDto[]>(initialProducts ?? []);
  const [ready, setReady] = useState(seeded);

  useEffect(() => {
    // Сервер уже отдал каталог — второй запрос только перерисовал бы полку.
    if (seeded) return;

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
  }, [seeded]);

  const storeHref = lang === 'en' ? '/en/agents' : '/agents';

  const featured = products.filter((product) => product.featured);
  const rest = products.filter((product) => !product.featured);
  let ordered = dedupeById([...featured, ...rest]);

  if (slugs.length > 0) {
    const bySlug = new Map(products.map((product) => [product.slug, product]));
    const preferred = slugs
      .map((slug) => bySlug.get(slug))
      .filter((product): product is CatalogProductDto => Boolean(product));
    const preferredIds = new Set(preferred.map((product) => product.id));
    ordered = [...preferred, ...ordered.filter((product) => !preferredIds.has(product.id))];
  }

  const top = ordered.slice(0, limit);

  if (!ready) {
    return (
      <section aria-label={copy.landing.title} className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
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
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-eyebrow uppercase text-agentos-subtle">{copy.landing.eyebrow}</p>
            <h2
              id="featured-agents-title"
              className="mt-4 max-w-[620px] text-h2 font-semibold text-balance text-agentos-ink sm:text-h2-lg"
            >
              {copy.landing.title}
            </h2>
          </div>
          <p className="max-w-[420px] text-body text-agentos-muted">{copy.landing.lead}</p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {top.map((product) => {
            const price = lowestPrice(product);
            const hasPrice = price !== null;
            const text = product.copy[lang] ?? product.copy.ru;
            const category =
              product.kind === 'subscription'
                ? copy.card.subscription
                : product.kind === 'bundle'
                  ? copy.card.badgeBundle
                  : (copy.catalog.categories[product.category] ?? product.category);
            const priceLabel = hasPrice
              ? product.kind === 'subscription'
                ? `${formatUsd(price)}${copy.card.perMonth}`
                : `${copy.card.from} ${formatUsd(price)}`
              : copy.card.onRequest;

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
                  <span className="rounded-control border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-meta uppercase tracking-[0.08em] text-agentos-graphite">
                    {category}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <h3 className="text-body-lg font-semibold leading-snug text-agentos-ink">{text.name}</h3>
                  {product.isBeta ? <BetaBadge label={copy.card.badgeBeta} /> : null}
                </div>
                <p className="mt-2 line-clamp-2 text-small leading-[1.55] text-agentos-muted">{text.summary}</p>

                <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                  <span className="text-ui font-medium tabular-nums text-agentos-ink">{priceLabel}</span>
                  <span className="inline-flex items-center gap-1 text-small text-agentos-muted">
                    {copy.card.more}
                    <ArrowRight size={13} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                </div>

                <Link
                  href={detailHref(lang, product.slug, product.kind)}
                  className="absolute inset-0 rounded-agentos focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                  aria-label={copy.card.open(text.name)}
                />
              </article>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col items-center gap-4">
          {showCta && (
            <Link
              href={storeHref}
              className="inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-8 text-body font-medium text-agentos-inverseInk transition duration-200 hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg motion-safe:hover:-translate-y-0.5 sm:h-16 sm:px-10 sm:text-lead"
            >
              {ctaLabel ?? copy.landing.cta}
              <ArrowRight size={18} strokeWidth={1.7} aria-hidden="true" />
            </Link>
          )}
          <p className="max-w-[560px] text-center text-caption leading-[1.5] text-agentos-subtle">
            {copy.landing.note}
          </p>
        </div>
      </div>
    </section>
  );
}
