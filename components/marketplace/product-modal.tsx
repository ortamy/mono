'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';

import DevModeSurface from '@/components/admin/dev-mode-surface';
import ProductIcon from '@/components/marketplace/product-icon';
import RequestForm from '@/components/marketplace/request-form';
import { productLocaleCopy } from '@/components/marketplace/product-card';
import type { MarketplaceCopy } from '@/components/marketplace/copy';
import type {
  CatalogProductDto,
  CatalogTierDto,
  MarketplaceOrderDto,
  OrderResponse,
} from '@/lib/marketplace/api-types';
import {
  formatUsd,
  lowestPrice,
  orderedTiers,
  tierHasPrice,
  tierLimitRows,
} from '@/lib/marketplace/catalog-ui';

/**
 * Модалка товара: три тарифа, покупка с ценой или заявка без цены.
 *
 * База — `DevModeSurface` (Radix Dialog: фокус-трап, Esc, возврат фокуса,
 * bottom-sheet на мобиле), но с двумя размерами, как требует витрина:
 *  - `wide` — карточка товара: описание, фичи и три тарифа;
 *  - `md` — подтверждение заказа. Держать оба экрана в одном dialogs-стеке
 *    нельзя: два фокус-трапа конфликтуют, поэтому после успеха широкая
 *    поверхность закрывается, а `md` открывается вместо неё.
 *
 * Два разных действия, и это не дублирование:
 *  - цена назначена → `POST /api/marketplace/orders` создаёт заявку на тариф
 *    (сумму клиент не присылает — сервер берёт цену из каталога);
 *  - цены нет → форма заявки уходит в общую воронку лидов (`source:
 *    marketplace`). Заказ без цены не создаём: «$0» в счёте — это не оффер.
 *
 * Тон — `glass`: это единственное стеклянное поле модального экрана
 * (docs/ui/GLASS.md). Закрытие возвращает состояние в исходное, иначе повторный
 * клик по карточке показал бы прошлую заявку.
 */

type OrderError = 'auth' | 'rate' | 'generic';

export interface MarketplaceProductModalProps {
  product: CatalogProductDto | null;
  copy: MarketplaceCopy;
  lang: 'ru' | 'en';
  onClose: () => void;
}

export function MarketplaceProductModal({ product, copy, lang, onClose }: MarketplaceProductModalProps) {
  const [pendingTier, setPendingTier] = useState<string | null>(null);
  const [order, setOrder] = useState<MarketplaceOrderDto | null>(null);
  const [error, setError] = useState<OrderError | null>(null);
  /** Тир, на который запрошена заявка: показываем форму вместо сетки тарифов. */
  const [requestTier, setRequestTier] = useState<string | null>(null);

  function close() {
    setOrder(null);
    setError(null);
    setPendingTier(null);
    setRequestTier(null);
    onClose();
  }

  async function connect(tier: CatalogTierDto) {
    if (!product || pendingTier) return;
    setPendingTier(tier.tier);
    setError(null);

    try {
      const response = await fetch('/api/marketplace/orders/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productSlug: product.slug, tier: tier.tier }),
      });

      if (response.status === 401) {
        setError('auth');
        return;
      }
      if (response.status === 429) {
        setError('rate');
        return;
      }

      const payload = (await response.json()) as OrderResponse;
      if (!response.ok || !payload.ok || !payload.order) {
        setError('generic');
        return;
      }
      setOrder(payload.order);
    } catch {
      setError('generic');
    } finally {
      setPendingTier(null);
    }
  }

  const text = product ? productLocaleCopy(product, lang) : null;
  const tiers = product ? orderedTiers(product.tiers) : [];
  const priced = product ? lowestPrice(product) : null;
  const hasPrice = priced !== null;

  // Хуки уже вызваны, поэтому закрытая модалка — это null, а не пустая
  // поверхность: Radix Dialog без children невалиден по пропсам.
  if (!product || !text) {
    return null;
  }

  return (
    <>
      <DevModeSurface
        open={!order}
        onClose={close}
        size="wide"
        tone="glass"
        closeLabel={copy.request.close}
        title={text.name}
        description={text.summary}
        actions={
          <span className="hidden items-center gap-2 sm:inline-flex">
            <span className="flex h-7 w-7 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
              <ProductIcon icon={product.icon} category={product.category} size={14} />
            </span>
            <span className="text-meta uppercase text-agentos-subtle">
              {copy.catalog.categories[product.category] ?? product.category}
            </span>
          </span>
        }
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <section aria-labelledby="marketplace-product-about">
            <h3 id="marketplace-product-about" className="text-eyebrow uppercase text-agentos-subtle">
              {copy.product.descriptionTitle}
            </h3>
            <p className="mt-2 max-w-[720px] text-small text-agentos-muted">{text.description}</p>
          </section>

          {text.features.length > 0 ? (
            <section aria-labelledby="marketplace-product-features" className="mt-6">
              <h3
                id="marketplace-product-features"
                className="text-eyebrow uppercase text-agentos-subtle"
              >
                {copy.product.featuresTitle}
              </h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {text.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-small text-agentos-muted">
                    <Check
                      size={14}
                      strokeWidth={1.9}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-agentos-ink"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="marketplace-product-tiers" className="mt-7">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3
                id="marketplace-product-tiers"
                className="text-eyebrow uppercase text-agentos-subtle"
              >
                {copy.product.tiersTitle}
              </h3>
              <p className="text-meta text-agentos-subtle">{copy.product.tiersLead}</p>
            </div>

            {tiers.length === 0 ? (
              <p className="mt-4 rounded-agentos border border-agentos-line bg-agentos-bg p-4 text-small text-agentos-muted">
                {copy.product.noTiers}
              </p>
            ) : requestTier ? (
              <div className="mt-4">
                <RequestForm product={product} lang={lang} tier={requestTier} />
              </div>
            ) : !hasPrice ? (
              <>
                {/* Цены нет ни у одного тарифа: сетка тарифов — справка о
                    лимитах, а действие одно — заявка. Открывать её вторым
                    кликом незачем, форма стоит сразу под тарифами. */}
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  {tiers.map((tier) => (
                    <TierCard
                      key={tier.tier}
                      tier={tier}
                      copy={copy}
                      pending={false}
                      disabled={false}
                      highlight={tier.tier === 'mindful'}
                    />
                  ))}
                </div>
                <div className="mt-5">
                  <RequestForm product={product} lang={lang} />
                </div>
              </>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {tiers.map((tier) => (
                  <TierCard
                    key={tier.tier}
                    tier={tier}
                    copy={copy}
                    pending={pendingTier === tier.tier}
                    disabled={pendingTier !== null}
                    highlight={tier.tier === 'mindful'}
                    onBuy={() => connect(tier)}
                    onRequest={() => {
                      setError(null);
                      setRequestTier(tier.tier);
                    }}
                  />
                ))}
              </div>
            )}

            {error ? (
              <p role="alert" aria-live="polite" className="mt-4 text-small text-agentos-ink">
                {error === 'auth'
                  ? copy.product.authRequired
                  : error === 'rate'
                    ? copy.product.rateLimited
                    : copy.product.orderError}
                {error === 'auth' ? (
                  <>
                    {' '}
                    <Link
                      href="/login?next=/marketplace"
                      className="underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/40"
                    >
                      {copy.product.loginCta}
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
          </section>
        </div>
      </DevModeSurface>

      <DevModeSurface
        open={Boolean(order)}
        onClose={close}
        size="md"
        tone="glass"
        closeLabel={copy.request.close}
        title={copy.product.sentTitle}
        description={order ? copy.product.sentText(order.id) : ''}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {order ? (
            <dl className="grid gap-2 text-small">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-agentos-muted">{copy.myAgents.tierLabel}</dt>
                <dd className="font-medium text-agentos-ink">{order.tier}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-agentos-muted">{copy.product.tiersTitle}</dt>
                <dd className="font-medium tabular-nums text-agentos-ink">
                  {order.amountUsd > 0 ? formatUsd(order.amountUsd) : copy.limits.priceOnRequest}
                </dd>
              </div>
            </dl>
          ) : null}

          <div className="mt-auto pt-5">
            <button
              type="button"
              onClick={close}
              className="inline-flex h-11 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {copy.product.sentClose}
            </button>
          </div>
        </div>
      </DevModeSurface>
    </>
  );
}

function TierCard({
  tier,
  copy,
  pending,
  disabled,
  highlight,
  onBuy,
  onRequest,
}: {
  tier: CatalogTierDto;
  copy: MarketplaceCopy;
  pending: boolean;
  disabled: boolean;
  highlight: boolean;
  /** Есть только у товара с ценой; без обработчиков карточка — справка. */
  onBuy?: () => void;
  onRequest?: () => void;
}) {
  const priced = tierHasPrice(tier);
  const price = priced ? formatUsd(tier.priceUsd) : copy.limits.priceOnRequest;
  const rows = tierLimitRows(tier);
  const action = priced ? copy.card.buy : copy.card.request;

  return (
    <article
      className={
        highlight
          ? 'flex flex-col rounded-agentos border border-agentos-ink bg-agentos-bg p-4'
          : 'flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-4'
      }
    >
      <h4 className="text-ui font-semibold text-agentos-ink">{tier.title}</h4>
      <p className="mt-1 text-h3 tabular-nums text-agentos-ink">{price}</p>
      <p className="mt-1 text-meta text-agentos-subtle">{copy.limits.term(tier.termDays)}</p>

      <ul className="mt-3 space-y-1.5">
        {rows.map((row) => (
          <li key={row.key} className="text-meta text-agentos-muted">
            {row.key === 'runs'
              ? copy.limits.runs(row.value)
              : row.key === 'safetyRuns'
                ? copy.limits.safetyRuns(row.value)
                : row.key === 'pages'
                  ? copy.limits.pages(row.value)
                  : row.key === 'modes'
                    ? copy.limits.modes(row.items ?? [])
                    : copy.limits.artifacts(row.items ?? [])}
          </li>
        ))}
      </ul>

      {tier.features.length > 0 ? (
        <ul className="mt-3 space-y-1.5 border-t border-agentos-line pt-3">
          {tier.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2 text-meta text-agentos-muted">
              <Check size={12} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0 text-agentos-ink" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {onBuy || onRequest ? (
        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={priced ? onBuy : onRequest}
            disabled={disabled}
            aria-busy={pending}
            className={
              priced
                ? 'inline-flex h-10 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-60'
                : 'inline-flex h-10 w-full items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-60'
            }
          >
            {pending ? copy.product.sending : action}
          </button>
        </div>
      ) : null}
    </article>
  );
}
