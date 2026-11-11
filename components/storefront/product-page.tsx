import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';

import { BetaBadge } from '@/components/marketplace/beta-badge';
import { StubBadge } from '@/components/marketplace/stub-badge';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import ProductIcon from '@/components/marketplace/product-icon';
import { CardScan } from '@/components/storefront/card-scan';
import { PurchasePanel } from '@/components/storefront/purchase-panel';
import type { CatalogProductDto } from '@/lib/marketplace/api-types';
import { formatUsd, orderedTiers, tierHasPrice } from '@/lib/marketplace/catalog-ui';
import { toCatalogProductDto } from '@/lib/marketplace/dto';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';
import { TELEGRAM } from '@/lib/header-nav';
import { blockbeeConfigured } from '@/lib/payments/blockbee';
import { cn } from '@/lib/utils';

/**
 * Общий layout страницы SKU: агент и связка используют один каркас.
 *
 * Слева — контент (зачем, что входит, как работает, состав связки, тарифы,
 * похожие), справа — sticky `PurchasePanel` с ценой и OS-gate. На мобиле панель
 * идёт первой, чтобы цена и CTA были до длинного описания.
 *
 * Серверный компонент: весь контент и цены попадают в сырой HTML для SEO;
 * клиентский только остров покупки. Данные приходят из `getCatalogItemBySlug`
 * (тот же loader, что у каталога), а DTO для модалки собирает один маппинг.
 */
export function ProductPage({
  product,
  related,
  lang,
}: {
  product: MarketplaceCatalogItem;
  related: readonly MarketplaceCatalogItem[];
  lang: MarketplaceLang;
}) {
  const copy = marketplaceCopy(lang);
  const text = product.copy[lang] ?? product.copy.ru;
  const dto = toCatalogProductDto(product);
  const category = copy.catalog.categories[product.category] ?? product.category;
  const tiers = orderedTiers(dto.tiers);
  /**
   * Разовый товар (`isOneTime`, AEO-аудитор) не живёт в Agent OS: общий сценарий
   * «Подключите Agent OS» и FAQ про обязательную подписку — инструкция к другому
   * продукту. Для него берём ветку, где подписка не нужна.
   */
  const howSteps = dto.isOneTime ? copy.detail.howStepsOneTime : copy.detail.howSteps;
  const faq = dto.isOneTime ? copy.detail.faqOneTime : copy.detail.faq;
  const bundle = product.kind === 'bundle' ? dto.bundle : null;
  const delivery =
    product.deliveryMode === 'assisted' ? copy.card.deliveryAssisted : copy.card.deliverySelf;
  const isEn = lang === 'en';
  const catalogHref = isEn ? '/en/agents' : '/agents';
  /**
   * Доступность способов оплаты считает сервер, а не модалка: без ключа
   * BlockBee крипто-кнопка отвечала бы 503. Серверный компонент — самое раннее
   * место, где это известно; дальше флаг едет в PurchasePanel → модалку.
   */
  const methods = { crypto: blockbeeConfigured(), bank: true };
  /**
   * Сканер сайта — только там, где он продаёт сам товар.
   *
   * `ProductPage` общий для агентов, связок и обеих локалей, поэтому включать
   * блок «для всех» нельзя: у AX-дизайнера или связки скан не связан с покупкой.
   * Гейт по разовым SKU (`isOneTimeProduct`): AEO-аудитор и Web3 Trust Audit
   * показывают тот же бесплатный скан перед покупкой отчёта.
   */
  const scanEnabled = isOneTimeProduct(product.slug) && !dto.isStub;

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto w-full max-w-[1160px] px-5 py-8 sm:px-8 sm:py-10">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
          <Link href={isEn ? '/en' : '/'} className="transition-colors hover:text-agentos-ink">
            {copy.detail.breadcrumbHome}
          </Link>
          <span aria-hidden="true">/</span>
          <Link href={catalogHref} className="transition-colors hover:text-agentos-ink">
            {copy.detail.breadcrumbCatalog}
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-agentos-ink">{text.name}</span>
        </nav>

        <header className="mt-6 border-b border-agentos-line pb-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-ink">
                <ProductIcon icon={product.icon} category={product.category} size={20} />
              </span>
              <div>
                <p className="text-eyebrow uppercase text-agentos-subtle">{category}</p>
                <h1 className="mt-1 text-h2 text-balance text-agentos-ink sm:text-h1">{text.name}</h1>
                <p className="mt-3 max-w-[720px] text-body text-agentos-muted">{text.summary}</p>
                <p className="mt-3 text-meta text-agentos-subtle">{delivery}</p>
              </div>
            </div>
            <Link
              href={catalogHref}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-small text-agentos-muted transition-colors hover:text-agentos-ink"
            >
              <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
              {copy.detail.backToCatalog}
            </Link>
          </div>

          {dto.isStub ? (
            /*
             * Анонс: карточка опубликована заранее, но покупки нет. Это первое,
             * что должен прочитать клиент, — поэтому плашка стоит в заголовке,
             * а кнопка «Купить» в правой панели выключена и ведёт не в checkout.
             */
            <div
              role="note"
              className="mt-6 flex flex-col gap-2 rounded-agentos border border-agentos-line border-l-2 border-l-agentos-ink bg-agentos-card p-4 text-small leading-[1.6] text-agentos-muted sm:flex-row sm:items-center"
            >
              <StubBadge label={copy.card.badgeStub} />
              <p>
                {copy.detail.stubNote}{' '}
                <Link
                  href={TELEGRAM}
                  target="_blank"
                  rel="noreferrer"
                  className="text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-graphite"
                >
                  {copy.detail.betaContact}
                </Link>
              </p>
            </div>
          ) : product.isBeta ? (
            <div
              role="note"
              className="mt-6 flex flex-col gap-2 rounded-agentos border border-agentos-line border-l-2 border-l-agentos-warn bg-agentos-card p-4 text-small leading-[1.6] text-agentos-muted sm:flex-row sm:items-center"
            >
              <BetaBadge label={copy.card.badgeBeta} />
              <p>
                {copy.detail.betaNote}{' '}
                <Link
                  href={TELEGRAM}
                  target="_blank"
                  rel="noreferrer"
                  className="text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-graphite"
                >
                  {copy.detail.betaContact}
                </Link>
              </p>
            </div>
          ) : null}
        </header>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
          <div className="order-2 space-y-10 lg:order-1">
            {/* Сканер — первым блоком колонки: он доказывает пользу до цены,
                но не отбирает роль главного CTA у «Купить» в правой панели. */}
            {scanEnabled ? <CardScan product={dto} lang={lang} methods={methods} /> : null}

            {/* Зачем / что решает */}
            <section aria-labelledby="about-title">
              <h2 id="about-title" className="text-h3 text-agentos-ink">
                {copy.detail.aboutTitle}
              </h2>
              <p className="mt-3 max-w-[760px] whitespace-pre-line text-body leading-[1.7] text-agentos-muted">
                {text.description || text.summary}
              </p>
            </section>

            {/* Что входит */}
            {text.features.length > 0 ? (
              <section aria-labelledby="features-title">
                <h2 id="features-title" className="text-h3 text-agentos-ink">
                  {copy.detail.featuresTitle}
                </h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {text.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-card p-4 text-small text-agentos-muted"
                    >
                      <Check size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-agentos-ink" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* Как работает */}
            <section aria-labelledby="how-title">
              <h2 id="how-title" className="text-h3 text-agentos-ink">
                {copy.detail.howTitle}
              </h2>
              <ol className="mt-4 grid gap-4 sm:grid-cols-3">
                {howSteps.map((step, index) => (
                  <li key={step.title} className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
                    <p className="font-mono text-meta text-agentos-subtle">0{index + 1}</p>
                    <p className="mt-2 text-small font-medium text-agentos-ink">{step.title}</p>
                    <p className="mt-1 text-meta leading-[1.55] text-agentos-muted">{step.text}</p>
                  </li>
                ))}
              </ol>
            </section>

            {/* Состав связки */}
            {bundle && bundle.items.length > 0 ? (
              <section aria-labelledby="bundle-title">
                <h2 id="bundle-title" className="text-h3 text-agentos-ink">
                  {copy.detail.bundleTitle}
                </h2>
                <p className="mt-2 text-small text-agentos-muted">{copy.detail.bundleLead}</p>

                <ul className="mt-4 divide-y divide-agentos-line rounded-agentos border border-agentos-line bg-agentos-card">
                  {bundle.items.map((item) => (
                    <li key={item.slug} className="flex items-center justify-between gap-4 p-4">
                      <span className="flex min-w-0 items-center gap-3">
                        <ProductIcon icon={item.icon} category={item.category} size={16} />
                        <span className="truncate text-small text-agentos-ink">
                          {item.name[lang] ?? item.name.ru}
                        </span>
                      </span>
                      <span className="whitespace-nowrap text-small tabular-nums text-agentos-muted">
                        {formatUsd(item.priceUsd)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-small">
                  <span className="text-agentos-muted">
                    {copy.detail.bundleTotal}: {formatUsd(bundle.listTotalUsd)}
                  </span>
                  <span className="font-medium text-agentos-ink">
                    {copy.detail.bundleSave(formatUsd(bundle.saveUsd), bundle.savePercent)}
                  </span>
                </div>
              </section>
            ) : null}

            {/* Тарифы */}
            <section aria-labelledby="tiers-title">
              <h2 id="tiers-title" className="text-h3 text-agentos-ink">
                {copy.detail.tiersTitle}
              </h2>
              <p className="mt-2 text-small text-agentos-muted">{copy.detail.tiersLead}</p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {tiers.map((tier) => (
                  <article
                    key={tier.tier}
                    className={cn(
                      'flex flex-col rounded-agentos border bg-agentos-card p-5',
                      tier.tier === 'standard' ? 'border-agentos-ink' : 'border-agentos-line',
                    )}
                  >
                    <p className="text-eyebrow uppercase text-agentos-subtle">{tier.title}</p>
                    <p className="mt-2 text-h3 tabular-nums text-agentos-ink">
                      {tierHasPrice(tier) ? formatUsd(tier.priceUsd) : copy.limits.priceOnRequest}
                    </p>
                    <p className="mt-1 text-meta text-agentos-subtle">
                      {dto.isOneTime ? copy.detail.oneTime : copy.limits.term(tier.termDays)}
                    </p>

                    {tier.features.length > 0 ? (
                      <ul className="mt-4 space-y-2">
                        {tier.features.map((feature) => (
                          <li key={feature} className="flex items-start gap-2 text-small text-agentos-muted">
                            <Check size={14} strokeWidth={2} className="mt-0.5 shrink-0 text-agentos-ink" aria-hidden="true" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>

            {/* FAQ */}
            <section aria-labelledby="faq-title">
              <h2 id="faq-title" className="text-h3 text-agentos-ink">
                {copy.detail.faqTitle}
              </h2>
              <div className="mt-4 divide-y divide-agentos-line rounded-agentos border border-agentos-line bg-agentos-card">
                {faq.map((item) => (
                  <details key={item.q} className="group px-4 py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-small font-medium text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span
                        aria-hidden="true"
                        className="text-h3 leading-none text-agentos-muted transition-transform group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <p className="mt-2 max-w-[760px] text-small leading-[1.65] text-agentos-muted">
                      {item.a}
                    </p>
                  </details>
                ))}
              </div>
            </section>

            {/* Похожие */}
            {related.length > 0 ? (
              <section aria-labelledby="related-title">
                <h2 id="related-title" className="text-h3 text-agentos-ink">
                  {copy.detail.relatedTitle}
                </h2>
                <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {related.map((item) => {
                    const itemText = item.copy[lang] ?? item.copy.ru;
                    const itemPrice = item.tiers.find((tier) => tier.tier === 'standard')?.priceUsd ?? 0;
                    return (
                      <li key={item.slug}>
                        <Link
                          href={
                            isEn
                              ? `${item.kind === 'bundle' ? '/en/bundles' : '/en/agents'}/${item.slug}`
                              : `${item.kind === 'bundle' ? '/bundles' : '/agents'}/${item.slug}`
                          }
                          className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-4 transition-colors hover:border-agentos-ink"
                        >
                          <span className="flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                            <ProductIcon icon={item.icon} category={item.category} size={15} />
                          </span>
                          <span className="mt-3 text-small font-medium text-agentos-ink">{itemText.name}</span>
                          <span className="mt-1 line-clamp-2 text-meta text-agentos-muted">{itemText.summary}</span>
                          <span className="mt-auto pt-3 text-meta tabular-nums text-agentos-ink">
                            {itemPrice > 0 ? `${copy.card.from} ${formatUsd(itemPrice)}` : copy.card.onRequest}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            <Link
              href={catalogHref}
              className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink"
            >
              <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
              {copy.detail.backToCatalog}
            </Link>
          </div>

          <div className="order-1 lg:order-2">
            <PurchasePanel product={dto} methods={methods} />
          </div>
        </div>
      </div>
    </div>
  );
}
