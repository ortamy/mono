'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import DevModeSurface from '@/components/admin/dev-mode-surface';
import { BankInvoicePanel } from '@/components/marketplace/bank-invoice-panel';
import { CheckoutSummary } from '@/components/marketplace/checkout-summary';
import type { MarketplaceCopy } from '@/components/marketplace/copy';
import { OrderTotals } from '@/components/marketplace/order-totals';
import { PaymentMethodSelector } from '@/components/marketplace/payment-method-selector';
import { PromoCodeField } from '@/components/marketplace/promo-code-field';
import ProductIcon from '@/components/marketplace/product-icon';
import { productLocaleCopy } from '@/components/marketplace/product-card';
import RequestForm from '@/components/marketplace/request-form';
import { CryptoInvoicePanel } from '@/components/payments/crypto-invoice-panel';
import type {
  CatalogProductDto,
  CatalogTierDto,
  CheckoutInvoiceDto,
  CheckoutMethodDto,
  CheckoutMethodsDto,
} from '@/lib/marketplace/api-types';
import {
  formatDate,
  formatUsd,
  orderedTiers,
  tierHasPrice,
  tierLimitRows,
} from '@/lib/marketplace/catalog-ui';
import { checkoutResumeHref } from '@/lib/marketplace/checkout-return';
import type { MarketplaceTier } from '@/lib/marketplace/types';
import { cn } from '@/lib/utils';

/**
 * Checkout агента: одна модалка со шагами overview → checkout → invoice → done.
 *
 * Почему одна поверхность, а не два диалога: Radix Dialog держит фокус-трап и
 * возврат фокуса; второй `Dialog` поверх первого конфликтует с ним (это уже
 * ломало подтверждение заказа). Поэтому шаги переключаются внутри одного
 * `DevModeSurface`.
 *
 * Стекло — только сама оболочка (`tone="glass"`). Внутри — матовые карточки и
 * линии: один `backdrop-filter` на экран, иначе мобильный скролл просаживается.
 *
 * Деньги не считаются здесь. Цена, скидка и сумма к оплате приходят с сервера
 * (promo → preview, pay → invoice); клиент показывает их как есть.
 */

type Step = 'overview' | 'checkout' | 'invoice' | 'done';
type Status = 'idle' | 'loading' | 'error';

export interface MarketplaceCheckoutModalProps {
  product: CatalogProductDto | null;
  copy: MarketplaceCopy;
  lang: 'ru' | 'en';
  /** Доступность методов из каталога: крипта без ключа BlockBee не показывается. */
  methods?: CheckoutMethodsDto;
  /** Вызывается один раз, когда заказ получил доступ (например, redirect на next). */
  onCompleted?: () => void;
  /**
   * Возврат после входа (разовый товар): тариф, который клиент выбрал до
   * логина. Если он есть, модалка открывается сразу на шаге оплаты с этим
   * тарифом, а не на обзоре. `undefined` — обычное открытие по клику.
   */
  resumeTier?: string | null;
  /**
   * Сайт, который клиент отсканировал в карточке (разовый AEO-отчёт). Если не
   * передан, модалка читает `?site=` из URL: сканер обновляет query, чтобы
   * sticky-панель «Купить» тоже не теряла сайт.
   */
  siteUrl?: string | null;
  onClose: () => void;
}

const DEFAULT_METHODS: CheckoutMethodsDto = { crypto: true, bank: true };

function defaultTier(product: CatalogProductDto): MarketplaceTier {
  const priced = orderedTiers(product.tiers).find((tier) => tierHasPrice(tier));
  return (priced ?? orderedTiers(product.tiers)[0])?.tier ?? 'standard';
}

export function MarketplaceCheckoutModal({
  product,
  copy,
  lang,
  methods = DEFAULT_METHODS,
  onCompleted,
  resumeTier,
  siteUrl,
  onClose,
}: MarketplaceCheckoutModalProps) {
  /**
   * Возврат после входа: тариф, который клиент выбрал до логина. Панель карточки
   * монтирует модалку уже открытой (product != null), поэтому начальный шаг и
   * тариф берём из пропа сразу — без эффекта и лишнего кадра с обзором.
   * Неизвестный/подменённый тариф игнорируем: останется дефолт и обзор.
   */
  const resumeMatch =
    resumeTier && product
      ? (product.tiers.find((item) => item.tier === resumeTier && tierHasPrice(item)) ?? null)
      : null;

  const [step, setStep] = useState<Step>(() => (resumeMatch ? 'checkout' : 'overview'));
  const [tierId, setTierId] = useState<MarketplaceTier>(() =>
    resumeMatch?.tier ?? (product ? defaultTier(product) : 'standard'),
  );
  const [requestTier, setRequestTier] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [method, setMethod] = useState<CheckoutMethodDto>(methods.crypto ? 'blockbee' : 'manual');
  const [promo, setPromo] = useState<{
    code: string;
    percent: number;
    amountUsd: number;
    discountUsd: number;
  } | null>(null);
  const [promoPending, setPromoPending] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<CheckoutInvoiceDto | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  /** Нет живой Agent OS: сервер ответил OS_REQUIRED/OS_INACTIVE на создание заказа. */
  const [osRequired, setOsRequired] = useState<'OS_REQUIRED' | 'OS_INACTIVE' | null>(null);
  const [installExpiresAt, setInstallExpiresAt] = useState<string | null>(null);
  /** Ручной «Проверить»: перезапускает поллинг, не дожидаясь следующего тика. */
  const [refreshKey, setRefreshKey] = useState(0);
  /** Защита от повторного redirect, если поллинг успел тикнуть дважды. */
  const completedRef = useRef(false);

  const tiers = useMemo(() => (product ? orderedTiers(product.tiers) : []), [product]);
  const tier = tiers.find((item) => item.tier === tierId) ?? tiers[0] ?? null;
  const methodCrypto = methods.crypto;
  const text = product ? productLocaleCopy(product, lang) : null;

  /*
   * Крипта может исчезнуть после загрузки каталога (нет ключа BlockBee).
   * В этом случае выбранный BlockBee не должен ни показываться активным, ни
   * уходить на сервер: рендерим ручной счёт, а не гарантированный 503.
   */
  const activeMethod: CheckoutMethodDto =
    method === 'blockbee' && !methodCrypto ? 'manual' : method;

  /*
   * Поллинг статуса. Браузер не решает, что оплата прошла: он спрашивает
   * сервер, а сервер читает заказ, который обновляют вебхук/админ.
   */
  useEffect(() => {
    if (step !== 'invoice' || !orderId) return;

    let cancelled = false;

    const tick = async () => {
      try {
        const response = await fetch(`/api/marketplace/orders/${orderId}/`, {
          headers: { accept: 'application/json' },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          order?: { status?: string; grantExpiresAt?: string | null };
          install?: { expiresAt?: string | null } | null;
        };
        if (cancelled) return;
        if (payload.order?.status === 'granted') {
          setInstallExpiresAt(
            payload.install?.expiresAt ?? payload.order.grantExpiresAt ?? null,
          );
          setStep('done');
          if (!completedRef.current) {
            completedRef.current = true;
            onCompleted?.();
          }
        }
      } catch {
        // Сеть моргнула — следующий тик попробует снова.
      }
    };

    void tick();
    const timer = window.setInterval(tick, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [step, orderId, refreshKey]);

  if (!product || !tier || !text) return null;

  const basePrice = tierHasPrice(tier) ? tier.priceUsd : 0;
  const payable = promo ? promo.amountUsd : basePrice;
  const discountUsd = promo ? promo.discountUsd : 0;
  /** Куда вернуть клиента после покупки ОС: текущая витрина/каталог. */
  const returnTo =
    typeof window === 'undefined'
      ? '/marketplace'
      : `${window.location.pathname}${window.location.search}`;
  const osHref = `/pricing?next=${encodeURIComponent(returnTo)}`;
  /**
   * Ссылка на вход для разового товара (AEO): возвращаем человека не просто на
   * карточку, а в открытый checkout с выбранным тарифом (`checkout-return.ts`).
   * Для остальных SKU — прежний возврат на страницу: их воронку не меняем.
   */
  const authNext =
    product.isOneTime && tier ? checkoutResumeHref(returnTo, tier.tier) : returnTo;
  /** После покупки ОС ведём в обзор кабинета, после агента — к списку агентов. */
  const doneHref = product?.kind === 'subscription' ? '/dashboard' : '/dashboard/agents';

  const title =
    step === 'invoice'
      ? copy.checkout.invoiceTitle
      : step === 'done'
        ? copy.checkout.paidTitle
        : step === 'checkout'
          ? copy.checkout.title(text.name)
          : text.name;
  const description = step === 'overview' ? text.summary : copy.checkout.description;

  function resetOrder() {
    setOrderId(null);
    setInvoice(null);
    setError(null);
    setStatus('idle');
    setOsRequired(null);
  }

  function chooseTier(option: CatalogTierDto) {
    setTierId(option.tier);
    resetOrder();
    // Скидка привязана к сумме тарифа: после смены её надо пересчитать заново.
    setPromo(null);
    setPromoError(null);
  }

  async function applyPromo(code: string) {
    if (!product || !tier) return;
    setPromoPending(true);
    setPromoError(null);

    try {
      const response = await fetch('/api/marketplace/promo/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productSlug: product.slug, tier: tier.tier, code }),
      });

      if (response.status === 401) {
        setAuthRequired(true);
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        percent?: number;
        amountUsd?: number;
        discountUsd?: number;
      } | null;

      if (
        !response.ok ||
        !payload?.ok ||
        !payload.code ||
        typeof payload.percent !== 'number' ||
        typeof payload.amountUsd !== 'number' ||
        typeof payload.discountUsd !== 'number'
      ) {
        setPromoError(copy.checkout.promoError);
        return;
      }

      setPromo({
        code: payload.code,
        percent: payload.percent,
        amountUsd: payload.amountUsd,
        discountUsd: payload.discountUsd,
      });
      setPromoError(null);
    } catch {
      setPromoError(copy.checkout.promoError);
    } finally {
      setPromoPending(false);
    }
  }

  async function pay() {
    if (!product || !tier) return;
    setStatus('loading');
    setError(null);
    setAuthRequired(false);
    setRateLimited(false);
    setOsRequired(null);

    try {
      let id = orderId;
      // Страховка от рассинхрона: если BlockBee не сконфигурирован, заказ
      // создаётся ручным, а не падает в 503 на шаге оплаты.
      let effectiveMethod: CheckoutMethodDto = activeMethod;

      if (!id) {
        /*
         * Сайт берём из пропа сканера, а если его нет — из `?site=`: панель
         * покупки монтируется раньше скана, но query читается в момент оплаты,
         * поэтому sticky-кнопка «Купить» тоже сохраняет сайт.
         */
        const querySite =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('site')
            : null;
        const effectiveSiteUrl = (siteUrl || querySite || '').trim();
        const orderResponse = await fetch('/api/marketplace/orders/', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            productSlug: product.slug,
            tier: tier.tier,
            ...(product.isOneTime && effectiveSiteUrl ? { siteUrl: effectiveSiteUrl } : {}),
          }),
        });

        if (orderResponse.status === 401) {
          setAuthRequired(true);
          setStatus('idle');
          return;
        }
        if (orderResponse.status === 429) {
          setRateLimited(true);
          setStatus('idle');
          return;
        }

        const orderPayload = (await orderResponse.json().catch(() => null)) as {
          ok?: boolean;
          code?: string;
          order?: { id?: string; provider?: string; pending?: boolean };
        } | null;

        /*
         * Агент без живой Agent OS сервер не продаёт: 403 OS_REQUIRED/OS_INACTIVE.
         * Это не «ошибка оплаты», а следующий шаг продукта — показываем CTA на
         * подписку, а не generic-текст.
         *
         * Разовый товар (`isOneTime`, AEO-аудитор) сюда не попадает: сервер
         * разрешает заказ без `canBuyAgents`, поэтому блок ниже — только про
         * агентов платформы.
         */
        if (orderResponse.status === 403) {
          if (orderPayload?.code === 'OS_REQUIRED' || orderPayload?.code === 'OS_INACTIVE') {
            setOsRequired(orderPayload.code);
            setStatus('idle');
            return;
          }
        }

        if (!orderResponse.ok || !orderPayload?.ok || !orderPayload.order?.id) {
          setError(copy.checkout.genericError);
          setStatus('error');
          return;
        }
        id = orderPayload.order.id;
        setOrderId(id);

        // Заказ уже с выставленным счётом (клиент вернулся к оплате): берём
        // способ из заказа, иначе сервер ответит 409 «счёт уже выставлен».
        const provider = orderPayload.order.provider;
        if (
          orderPayload.order.pending &&
          (provider === 'manual' || provider === 'blockbee')
        ) {
          effectiveMethod = provider;
          setMethod(provider);
        }
      }

      const payResponse = await fetch(`/api/marketplace/orders/${id}/pay/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          method: effectiveMethod,
          promoCode: promo?.code,
        }),
      });

      if (payResponse.status === 401) {
        setAuthRequired(true);
        setStatus('idle');
        return;
      }
      if (payResponse.status === 429) {
        setRateLimited(true);
        setStatus('idle');
        return;
      }

      const payPayload = (await payResponse.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        invoice?: CheckoutInvoiceDto;
      } | null;

      if (payPayload?.code === 'PROMO_REJECTED') {
        setPromo(null);
        setPromoError(copy.checkout.promoError);
        setStatus('idle');
        return;
      }

      if (!payResponse.ok || !payPayload?.ok || !payPayload.invoice) {
        setError(
          payPayload?.code === 'CRYPTO_UNAVAILABLE'
            ? copy.checkout.cryptoUnavailable
            : copy.checkout.genericError,
        );
        setStatus('error');
        return;
      }

      setInvoice(payPayload.invoice);
      setMethod(payPayload.invoice.method);
      setStep('invoice');
      setStatus('idle');
    } catch {
      setError(copy.checkout.genericError);
      setStatus('error');
    }
  }

  function close() {
    // Сбрасываем только UI. Сам заказ и счёт живут на сервере: клиент может
    // вернуться к оплате из «Мои агенты» или повторным открытием модалки.
    setStep('overview');
    setOrderId(null);
    setInvoice(null);
    setPromo(null);
    setPromoError(null);
    setError(null);
    setStatus('idle');
    setAuthRequired(false);
    setRateLimited(false);
    setInstallExpiresAt(null);
    setOsRequired(null);
    onClose();
  }

  const terminal = step === 'done';

  return (
    <DevModeSurface
      open={Boolean(product)}
      onClose={close}
      size="wide"
      tone="glass"
      closeLabel={copy.request.close}
      title={title}
      description={description}
    >
      {terminal ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-ink">
            <CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h3 className="text-h3 text-agentos-ink">{copy.checkout.paidTitle}</h3>
          <p className="max-w-[420px] text-small text-agentos-muted">
            {installExpiresAt
              ? copy.checkout.paidText(formatDate(installExpiresAt, lang) ?? '')
              : copy.checkout.paidForever}
          </p>
          <Link
            href={doneHref}
            className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {copy.checkout.doneCta}
          </Link>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          <div className="min-h-0 px-4 py-4 sm:px-6 sm:py-5 md:w-[55%] md:overflow-y-auto md:border-r md:border-agentos-line">
            {step === 'overview' ? (
              <OverviewPanel
                product={product}
                tier={tier}
                copy={copy}
                lang={lang}
                requestTier={requestTier}
                onRequestTier={setRequestTier}
                onPick={(option) => {
                  chooseTier(option);
                  setStep('checkout');
                }}
              />
            ) : (
              <CheckoutSummary
                product={product}
                tier={tier}
                copy={copy}
                lang={lang}
                tiers={tiers}
                tierLocked={step === 'invoice'}
                onSelectTier={chooseTier}
              />
            )}
          </div>

          <div className="flex min-h-0 flex-col px-4 py-4 sm:px-6 sm:py-5 md:w-[45%] md:overflow-y-auto">
            {step === 'checkout' ? (
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-eyebrow uppercase text-agentos-subtle">
                    {copy.checkout.methodsTitle}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('overview');
                      resetOrder();
                    }}
                    className="text-meta text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {copy.checkout.back}
                  </button>
                </div>

                {osRequired ? (
                  <div
                    role="alert"
                    className="rounded-agentos border border-agentos-line bg-agentos-card p-4"
                  >
                    <h3 className="text-h3 text-agentos-ink">{copy.checkout.osRequiredTitle}</h3>
                    <p className="mt-2 text-small leading-[1.55] text-agentos-muted">
                      {copy.checkout.osRequiredText}
                    </p>
                    <Link
                      href={osHref}
                      className="mt-4 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                    >
                      {copy.checkout.connectOs}
                    </Link>
                    <p className="mt-2 text-meta text-agentos-subtle">{copy.checkout.osPrice}</p>
                  </div>
                ) : null}

                <PaymentMethodSelector
                  value={activeMethod}
                  onChange={setMethod}
                  copy={copy.checkout}
                  cryptoEnabled={methodCrypto}
                  disabled={status === 'loading'}
                />

                {!methodCrypto ? (
                  <p className="text-meta text-agentos-muted">{copy.checkout.cryptoUnavailable}</p>
                ) : null}

                <PromoCodeField
                  copy={copy.checkout}
                  applied={promo}
                  pending={promoPending}
                  error={promoError}
                  disabled={status === 'loading'}
                  onApply={applyPromo}
                  onRemove={() => {
                    setPromo(null);
                    setPromoError(null);
                  }}
                />

                <div className="mt-auto space-y-3 pt-2">
                  <OrderTotals
                    priceUsd={basePrice}
                    discountUsd={discountUsd}
                    amountUsd={payable}
                    discountPercent={promo?.percent ?? 0}
                    copy={copy.checkout}
                  />

                  <button
                    type="button"
                    onClick={pay}
                    /* Заглушка не продаётся: кнопка выключена даже если модалку
                       открыли в обход панели. Серверный роут заказа тоже вернёт 409. */
                    disabled={
                      status === 'loading' || Boolean(osRequired) || !tierHasPrice(tier) || product.isStub === true
                    }
                    aria-busy={status === 'loading'}
                    className="inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {status === 'loading' ? (
                      <ThinkingOrb state="working" size={20} label={copy.checkout.paying} />
                    ) : null}
                    {status === 'loading' ? copy.checkout.paying : copy.checkout.pay}
                  </button>

                  <p className="text-meta leading-[1.5] text-agentos-subtle">
                    {activeMethod === 'manual' ? copy.checkout.bankNote : copy.checkout.activateNote}
                  </p>

                  {product.isStub ? (
                    <p
                      className="border-t border-agentos-line pt-3 text-meta leading-[1.5] text-agentos-subtle"
                      data-stub="true"
                    >
                      {copy.detail.stubHint}
                    </p>
                  ) : product.isBeta ? (
                    <p className="border-t border-agentos-line pt-3 text-meta leading-[1.5] text-agentos-subtle">
                      {copy.checkout.betaDisclaimer}
                    </p>
                  ) : null}

                  {error ? (
                    <p role="alert" className="text-small text-agentos-ink">
                      {error}
                    </p>
                  ) : null}

                  {rateLimited ? (
                    <p role="alert" className="text-small text-agentos-ink">
                      {copy.checkout.rateText}
                    </p>
                  ) : null}

                  {authRequired ? <AuthPrompt copy={copy} next={authNext} report={product.isOneTime === true} /> : null}
                </div>
              </div>
            ) : null}

            {step === 'invoice' && invoice ? (
              <div className="space-y-4">
                {invoice.method === 'blockbee' && invoice.crypto ? (
                  <CryptoInvoicePanel
                    invoice={invoice.crypto}
                    amountUsd={invoice.amountUsd}
                    copy={copy.checkout}
                  />
                ) : null}

                {invoice.method === 'manual' && invoice.bank ? (
                  <BankInvoicePanel
                    invoice={invoice.bank}
                    amountUsd={invoice.amountUsd}
                    copy={copy.checkout}
                  />
                ) : null}

                <div className="flex items-center justify-between gap-2 border-t border-agentos-line pt-3">
                  <p className="text-meta text-agentos-subtle">
                    {copy.checkout.orderLabel}: <span className="font-mono">{invoice.orderId.slice(0, 8)}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setRefreshKey((key) => key + 1)}
                    className="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {copy.checkout.refresh}
                  </button>
                </div>

                {authRequired ? <AuthPrompt copy={copy} next={authNext} report={product.isOneTime === true} /> : null}
              </div>
            ) : null}

            {step === 'overview' ? (
              <div className="space-y-3">
                <p className="text-eyebrow uppercase text-agentos-subtle">
                  {copy.product.tiersTitle}
                </p>
                <div className="grid gap-3">
                  {tiers.map((option) => (
                    <OverviewTierCard
                      key={option.tier}
                      tier={option}
                      copy={copy}
                      oneTime={product.isOneTime === true}
                      onBuy={() => {
                        chooseTier(option);
                        setStep('checkout');
                      }}
                      onRequest={() => {
                        setTierId(option.tier);
                        setRequestTier(option.tier);
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </DevModeSurface>
  );
}

/**
 * Гость на шаге оплаты: сервер ответил 401. Ведём на вход с возвратом на
 * текущую страницу (`pathname + search`), а не на общий `/marketplace/`:
 * клиент пришёл из карточки товара (или из сканера в её hero), и после
 * авторизации обязан вернуться туда же, иначе покупка теряется.
 */
function AuthPrompt({
  copy,
  next,
  report,
}: {
  copy: MarketplaceCopy;
  next: string;
  /** Разовый товар: человек покупает отчёт, а не подписку — и текст про это. */
  report?: boolean;
}) {
  return (
    <div className="space-y-2 rounded-agentos border border-agentos-line bg-agentos-bg p-3">
      <p className="flex items-start gap-2 text-small text-agentos-ink">
        <TriangleAlert size={15} strokeWidth={1.7} aria-hidden="true" className="mt-0.5 shrink-0" />
        {report ? copy.checkout.authReportTitle : copy.checkout.authTitle}
      </p>
      <Link
        href={`/login?next=${encodeURIComponent(next)}`}
        className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        {copy.checkout.loginCta}
      </Link>
    </div>
  );
}

function OverviewPanel({
  product,
  tier,
  copy,
  lang,
  requestTier,
  onRequestTier,
  onPick,
}: {
  product: CatalogProductDto;
  tier: CatalogTierDto;
  copy: MarketplaceCopy;
  lang: 'ru' | 'en';
  requestTier: string | null;
  onRequestTier: (tier: string | null) => void;
  onPick: (tier: CatalogTierDto) => void;
}) {
  const text = productLocaleCopy(product, lang);
  const rows = tierLimitRows(tier);

  if (requestTier) {
    return (
      <div className="space-y-4">
        <RequestForm product={product} lang={lang} tier={requestTier} />
        <button
          type="button"
          onClick={() => onRequestTier(null)}
          className="text-meta text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {copy.checkout.back}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
          <ProductIcon icon={product.icon} category={product.category} size={16} />
        </span>
        <span className="text-eyebrow uppercase text-agentos-subtle">
          {copy.catalog.categories[product.category] ?? product.category}
        </span>
      </div>

      <section>
        <h3 className="text-eyebrow uppercase text-agentos-subtle">{copy.product.descriptionTitle}</h3>
        <p className="mt-2 text-small leading-[1.6] text-agentos-muted">{text.description}</p>
      </section>

      {text.features.length > 0 ? (
        <section>
          <h3 className="text-eyebrow uppercase text-agentos-subtle">{copy.product.featuresTitle}</h3>
          <ul className="mt-2 space-y-2">
            {text.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2 text-small text-agentos-muted">
                <span
                  aria-hidden="true"
                  className="mt-1 h-1 w-1 flex-none rounded-full bg-agentos-faint"
                />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="text-eyebrow uppercase text-agentos-subtle">{copy.checkout.limitsTitle}</h3>
        <ul className="mt-2 space-y-1.5">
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
      </section>
    </div>
  );
}

function OverviewTierCard({
  tier,
  copy,
  oneTime,
  onBuy,
  onRequest,
}: {
  tier: CatalogTierDto;
  copy: MarketplaceCopy;
  /** Разовый товар: срока подписки нет, есть один отчёт. */
  oneTime?: boolean;
  onBuy: () => void;
  onRequest: () => void;
}) {
  const priced = tierHasPrice(tier);
  const rows = tierLimitRows(tier).slice(0, 2);

  return (
    <article className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-ui font-semibold text-agentos-ink">{tier.title}</h4>
        <p className="text-ui tabular-nums text-agentos-ink">
          {priced
            ? formatUsd(tier.priceUsd)
            : tier.tier === 'super-smart'
              ? copy.limits.priceContactSales
              : copy.limits.priceOnRequest}
        </p>
      </div>
      <p className="mt-0.5 text-meta text-agentos-subtle">
        {oneTime ? copy.detail.oneTime : copy.limits.term(tier.termDays)}
      </p>

      {rows.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {rows.map((row) => (
            <li key={row.key} className="text-meta text-agentos-muted">
              {row.key === 'runs'
                ? copy.limits.runs(row.value)
                : row.key === 'pages'
                  ? copy.limits.pages(row.value)
                  : row.key === 'safetyRuns'
                    ? copy.limits.safetyRuns(row.value)
                    : row.key === 'modes'
                      ? copy.limits.modes(row.items ?? [])
                      : copy.limits.artifacts(row.items ?? [])}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-auto pt-3">
        <button
          type="button"
          onClick={priced ? onBuy : onRequest}
          className={cn(
            'inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-control px-3 text-ui font-medium transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
            priced
              ? 'bg-agentos-ink text-agentos-inverseInk hover:opacity-85'
              : 'border border-agentos-line bg-agentos-bg text-agentos-ink hover:bg-agentos-soft',
          )}
        >
          {priced ? copy.card.buy : copy.card.request}
        </button>
      </div>
    </article>
  );
}
