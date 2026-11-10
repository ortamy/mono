'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, TriangleAlert } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import { marketplaceCopy } from '@/components/marketplace/copy';
import { MarketplaceCheckoutModal } from '@/components/marketplace/checkout-modal';
import type { AccessResponse, CatalogProductDto, CheckoutMethodsDto, EntitlementsResponse } from '@/lib/marketplace/api-types';
import { formatUsd, lowestPrice, tierHasPrice } from '@/lib/marketplace/catalog-ui';
import { useLanguage } from '@/components/i18n/language-provider';
import { cn } from '@/lib/utils';

/**
 * Sticky-панель покупки на детальной странице.
 *
 * OS-gate проверяется до открытия модалки:
 *   • нет Agent OS → кнопка ведёт на `/pricing?next=<текущая страница>`, а не
 *     открывает checkout (иначе клиент заполнит заказ и получит 403);
 *   • у связки уже куплен компонент → 409-состояние с объяснением, покупка
 *     заблокирована;
 *   • всё в порядке → открывается общая `MarketplaceCheckoutModal`.
 *
 * Гость (401) получает обычную кнопку «Купить»: модалка сама покажет вход.
 * Ошибка чтения доступа не блокирует покупку — серверный заказ всё равно
 * проверяет ОС и вернёт `OS_REQUIRED`, если её нет.
 */

type Gate = 'checking' | 'guest' | 'ready' | 'no-os' | 'conflict' | 'owned' | 'stub';

export function PurchasePanel({
  product,
  methods,
}: {
  product: CatalogProductDto;
  /** Доступность методов оплаты с сервера: без BlockBee крипта не показывается. */
  methods?: CheckoutMethodsDto;
}) {
  const { lang } = useLanguage();
  const copy = marketplaceCopy(lang);
  const pathname = usePathname();
  const [gate, setGate] = useState<Gate>('checking');
  const [conflictName, setConflictName] = useState<string>('');
  const [osPriceUsd, setOsPriceUsd] = useState<number | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [accessResponse, entitlementsResponse] = await Promise.all([
          fetch('/api/marketplace/access/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
          fetch('/api/marketplace/entitlements/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
        ]);

        if (accessResponse.status === 401) {
          setGate('guest');
          return;
        }

        const access = (await accessResponse.json().catch(() => null)) as AccessResponse | null;
        const entitlements = (await entitlementsResponse.json().catch(() => null)) as
          | EntitlementsResponse
          | null;

        if (access?.os?.priceUsd) setOsPriceUsd(access.os.priceUsd);

        const installs = entitlements?.agents ?? [];

        // Уже куплен сам товар (агент или связка) — продление отдельным сценарием.
        const own = installs.find(
          (install) => install.usable && install.product.slug === product.slug,
        );
        if (own) {
          setGate('owned');
          return;
        }

        // Связка не продаётся, если один из её компонентов уже активен.
        if (product.kind === 'bundle' && product.bundle?.items.length) {
          const componentSlugs = new Set(product.bundle.items.map((item) => item.slug));
          const conflict = installs.find(
            (install) => install.usable && componentSlugs.has(install.product.slug),
          );
          if (conflict) {
            setConflictName(conflict.product.copy[lang]?.name ?? conflict.product.slug);
            setGate('conflict');
            return;
          }
        }

        if (access?.access && !access.access.canBuyAgents) {
          setGate('no-os');
          return;
        }

        setGate('ready');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Не блокируем: серверный заказ повторит проверку и вернёт OS_REQUIRED.
        setGate('ready');
      }
    }

    void load();
    return () => controller.abort();
  }, [product.slug, product.kind, product.bundle, lang]);

  const priced = lowestPrice(product);
  // Заглушка: карточка-анонс. Кнопка «Купить» рисуется выключенной, модалка не
  // открывается вовсе, а серверный заказ вернёт 409 — гейт не только визуальный.
  const isStub = product.isStub === true;
  // Заглушка перекрывает любой OS-gate: показываем только выключенную кнопку.
  const shownGate: Gate = isStub ? 'stub' : gate;
  const priceLabel = priced !== null ? `${copy.card.from} ${formatUsd(priced)}` : copy.card.onRequest;
  const termTier = product.tiers.find((tier) => tierHasPrice(tier)) ?? product.tiers[0] ?? null;
  const termLabel =
    termTier?.termDays != null
      ? copy.limits.term(termTier.termDays)
      : copy.myAgents.forever;
  const delivery =
    product.deliveryMode === 'assisted' ? copy.card.deliveryAssisted : copy.card.deliverySelf;
  const pricingHref = `/pricing?next=${encodeURIComponent(pathname)}`;
  const osPrice = osPriceUsd !== null ? formatUsd(osPriceUsd) : '$29';

  return (
    <aside className="lg:sticky lg:top-24">
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.detail.breadcrumbCatalog}</p>
        <p className="mt-2 text-h2 tabular-nums text-agentos-ink">{priceLabel}</p>
        <p className="mt-1 text-small text-agentos-muted">{termLabel}</p>
        <p className="mt-3 text-meta text-agentos-subtle">{delivery}</p>

        <div className="mt-5">
          {shownGate === 'stub' ? (
            /* Заглушка: никакого checkout. Кнопка настоящая `disabled`, чтобы
               поведение совпадало с видом, а подсказка объясняла, что делать. */
            <div className="space-y-2">
              <button
                type="button"
                disabled
                aria-disabled="true"
                data-stub="true"
                className="inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-soft px-5 text-ui font-medium text-agentos-subtle opacity-70"
              >
                {copy.detail.buy}
              </button>
              <p className="text-meta leading-[1.5] text-agentos-subtle">{copy.detail.stubHint}</p>
            </div>
          ) : null}

          {shownGate === 'checking' ? (
            <button
              type="button"
              disabled
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk opacity-60"
            >
              <ThinkingOrb state="working" size={20} label="Загрузка" />
              {copy.detail.buy}
            </button>
          ) : null}

          {shownGate === 'no-os' ? (
            <div className="space-y-2">
              <p className="text-small text-agentos-ink">{copy.detail.osGateTitle}</p>
              <p className="text-small leading-[1.55] text-agentos-muted">{copy.detail.osGateText}</p>
              <Link
                href={pricingHref}
                className="inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.detail.connectOs}
                <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
              <p className="text-meta text-agentos-subtle">
                {copy.detail.osPrice.replace('$29', osPrice)}
              </p>
            </div>
          ) : null}

          {shownGate === 'conflict' ? (
            <div className="space-y-2 rounded-agentos border border-agentos-line bg-agentos-bg p-3">
              <p className="flex items-start gap-2 text-small text-agentos-ink">
                <TriangleAlert size={15} strokeWidth={1.7} aria-hidden="true" className="mt-0.5 shrink-0" />
                {copy.detail.conflictTitle}
              </p>
              <p className="text-small leading-[1.55] text-agentos-muted">
                {copy.detail.conflictText(conflictName)}
              </p>
            </div>
          ) : null}

          {shownGate === 'owned' ? (
            <div className="space-y-2">
              <p className="text-small text-agentos-ink">{copy.detail.ownedTitle}</p>
              <p className="text-small text-agentos-muted">{copy.detail.ownedText}</p>
              <Link
                href="/dashboard/agents"
                className="inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
              >
                {copy.detail.openDashboard}
              </Link>
            </div>
          ) : null}

          {shownGate === 'ready' || shownGate === 'guest' ? (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {copy.detail.buy}
              <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <p className={cn('mt-3 text-meta text-agentos-subtle')}>{copy.checkout.activateNote}</p>
      </div>

      <MarketplaceCheckoutModal
        product={open && !isStub ? product : null}
        copy={copy}
        lang={lang}
        methods={methods}
        onClose={() => setOpen(false)}
      />
    </aside>
  );
}
