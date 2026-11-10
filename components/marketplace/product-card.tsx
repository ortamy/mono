'use client';

import { motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import { ArrowRight, Lock } from 'lucide-react';

import ProductIcon from '@/components/marketplace/product-icon';
import { BetaBadge } from '@/components/marketplace/beta-badge';
import { StubBadge } from '@/components/marketplace/stub-badge';
import type { MarketplaceCopy } from '@/components/marketplace/copy';
import type { CatalogProductDto } from '@/lib/marketplace/api-types';
import { formatUsd, isNewProduct, lowestPrice } from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';

/**
 * Карточка товара в каталоге.
 *
 * Правила, которые держат сетку ровной (docs/ui/RULES.md §6.1):
 *  - карточка — `flex flex-col`, футер с действием — `mt-auto pt-4`: нижние
 *    края действий стоят на одной линии даже при разной длине описания;
 *  - высоту задаёт `grid` ряда, `h-full` не нужен;
 *  - клик по всей карточке открывает модалку. Кликабельная область — невидимая
 *    `button` поверх карточки (stretched target), а не обработчик на тексте:
 *    работают клавиатура, фокус-ринг и скринридер, а внутри остаётся обычная
 *    разметка (кнопка внутри кнопки была бы невалидной).
 *
 * Движение — только `opacity`/`transform`, 150 мс на hover; при
 * `prefers-reduced-motion` карточка появляется без сдвига и задержки.
 *
 * Hover — подъём на 2 px и подсветка рамки `border-agentos-ink`. Тени нет:
 * белая/цветная тень на тёмной теме читается как неон (docs/ui/RULES.md §2),
 * глубину дают только рамка и поверхность.
 */
export interface MarketplaceProductCardProps {
  product: CatalogProductDto;
  /** Порядковый номер в сетке: задаёт задержку staggered-появления. */
  index: number;
  copy: MarketplaceCopy;
  lang: 'ru' | 'en';
}

/** Копия товара на языке витрины; RU — запасной вариант. */
export function productLocaleCopy(product: CatalogProductDto, lang: 'ru' | 'en') {
  return product.copy[lang] ?? product.copy.ru;
}

export function MarketplaceProductCard({
  product,
  index,
  copy,
  lang,
}: MarketplaceProductCardProps) {
  const reduceMotion = useReducedMotion();
  const text = productLocaleCopy(product, lang);
  // Самая дешёвая НАЗНАЧЕННАЯ цена среди тарифов: ноль — это «не утверждена»,
  // а не бесплатно, поэтому в «от» он не попадает.
  const priced = lowestPrice(product);
  const hasPrice = priced !== null;
  // Заглушка: карточка-анонс. Цена видна, но покупки нет — ни модалки, ни
  // детальной кнопки «Купить»; серверный заказ тоже вернёт 409.
  const isStub = product.isStub === true;
  const categoryLabel = copy.catalog.categories[product.category] ?? product.category;
  const priceLabel = hasPrice ? `${copy.card.from} ${formatUsd(priced)}` : copy.card.onRequest;
  const actionLabel = isStub
    ? copy.card.comingSoon
    : hasPrice
      ? copy.card.buy
      : copy.card.request;
  const delay = Math.min(index, 8) * 0.04;
  const base = lang === 'en' ? '/en' : '';
  const href =
    product.kind === 'bundle'
      ? `${base}/bundles/${product.slug}`
      : product.kind === 'subscription'
        ? `${base}/pricing`
        : `${base}/agents/${product.slug}`;

  return (
    <motion.article
      id={product.slug}
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : 0.22,
        delay: reduceMotion ? 0 : delay,
        ease: 'easeOut',
      }}
      className={cn(
        'group relative flex flex-col scroll-mt-24 rounded-agentos border border-agentos-line bg-agentos-card p-5',
        'transition-transform duration-150 ease-out',
        'hover:-translate-y-0.5 hover:border-agentos-ink',
        'focus-within:ring-2 focus-within:ring-agentos-ink/30 focus-within:ring-offset-2 focus-within:ring-offset-agentos-bg',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
          <ProductIcon icon={product.icon} category={product.category} size={18} />
        </span>

        <span className="flex flex-none items-center gap-1.5">
          {product.kind === 'bundle' ? (
            <span className="rounded-control border border-agentos-line bg-agentos-soft px-1.5 py-0.5 font-mono text-meta uppercase text-agentos-graphite">
              {copy.card.badgeBundle}
            </span>
          ) : null}
          {product.featured ? (
            <span className="rounded-control border border-agentos-line bg-agentos-bg px-1.5 py-0.5 font-mono text-meta uppercase text-agentos-graphite">
              {copy.card.badgeHit}
            </span>
          ) : null}
          {isNewProduct(product.createdAt) && !isStub ? (
            <span className="rounded-control border border-agentos-line bg-agentos-ink px-1.5 py-0.5 font-mono text-meta uppercase text-agentos-inverseInk">
              {copy.card.badgeNew}
            </span>
          ) : null}
        </span>
      </div>

      <p className="mt-4 text-eyebrow uppercase text-agentos-subtle">{categoryLabel}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <h3 className="text-h3 text-agentos-ink">{text.name}</h3>
        {isStub ? (
          <StubBadge label={copy.card.badgeStub} />
        ) : product.isBeta ? (
          <BetaBadge label={copy.card.badgeBeta} />
        ) : null}
      </div>
      <p className="mt-2 line-clamp-2 text-small text-agentos-muted">{text.summary}</p>

      {product.deliveryMode ? (
        <p className="mt-2 text-meta text-agentos-subtle">
          {product.deliveryMode === 'assisted'
            ? copy.card.deliveryAssisted
            : copy.card.deliverySelf}
        </p>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <span className="text-small font-medium tabular-nums text-agentos-ink">{priceLabel}</span>
        {/* Визуальная кнопка действия. Кликабельна не она, а растянутая цель
            ниже: вложенная кнопка в кнопку невалидна, а клавиатура и скринридер
            уже работают через `aria-label`. У заглушки кнопка неактивна:
            `aria-disabled` + приглушённый вид, и модалка не открывается. */}
        <span
          aria-hidden="true"
          aria-disabled={isStub ? 'true' : undefined}
          title={isStub ? copy.detail.stubHint : undefined}
          data-stub={isStub ? 'true' : undefined}
          className={cn(
            'inline-flex items-center gap-1 whitespace-nowrap rounded-control border px-2.5 py-1 text-meta font-medium',
            isStub
              ? 'cursor-not-allowed border-agentos-line bg-agentos-soft text-agentos-subtle opacity-70'
              : hasPrice
                ? 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk'
                : 'border-agentos-line bg-agentos-bg text-agentos-ink',
          )}
        >
          {actionLabel}
          {isStub ? <Lock size={12} strokeWidth={1.8} /> : <ArrowRight size={12} strokeWidth={1.8} />}
        </span>
      </div>

      {/* Растянутая цель клика: вся карточка ведёт на детальную страницу SKU. */}
      <Link
        href={href}
        aria-label={copy.card.open(text.name)}
        className="absolute inset-0 rounded-agentos focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
      />
    </motion.article>
  );
}
