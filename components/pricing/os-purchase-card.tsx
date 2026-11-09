'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check } from 'lucide-react';

import { marketplaceCopy } from '@/components/marketplace/copy';
import { MarketplaceCheckoutModal } from '@/components/marketplace/checkout-modal';
import { useLanguage } from '@/components/i18n/language-provider';
import type {
  AccessResponse,
  CatalogProductDto,
  CatalogResponse,
  CheckoutMethodsDto,
} from '@/lib/marketplace/api-types';
import { formatUsd, lowestPrice } from '@/lib/marketplace/catalog-ui';

/**
 * Agent OS на /pricing.
 *
 * Страница исторически продавала high-ticket внедрение, а OS-gate с детальных
 * страниц ведёт сюда за $29. Этот блок — единственная самостоятельная покупка:
 * цена из каталога (`os-base`), checkout-модалка и возврат ровно на `next`.
 *
 * `next` принимаем только как локальный путь (`/agents/...`). Иначе открытый
 * redirect: `//evil.example` или `https://…` увели бы клиента после оплаты.
 */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/dashboard';
  return raw;
}

export function OsPurchaseCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { lang } = useLanguage();
  const copy = marketplaceCopy(lang);
  const next = safeNext(searchParams.get('next'));

  const [product, setProduct] = useState<CatalogProductDto | null>(null);
  const [hasOs, setHasOs] = useState<boolean | null>(null);
  const [methods, setMethods] = useState<CheckoutMethodsDto | undefined>(undefined);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [catalogResponse, accessResponse] = await Promise.all([
          fetch('/api/marketplace/catalog/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
          fetch('/api/marketplace/access/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
        ]);

        if (catalogResponse.ok) {
          const payload = (await catalogResponse.json()) as CatalogResponse;
          if (payload.ok && Array.isArray(payload.products)) {
            setProduct(payload.products.find((item) => item.kind === 'subscription') ?? null);
            // Без ключа BlockBee крипто-способ не показываем: сервер уже посчитал.
            if (payload.methods) setMethods(payload.methods);
          }
        }

        if (accessResponse.status === 401) {
          setHasOs(false);
          return;
        }
        if (accessResponse.ok) {
          const payload = (await accessResponse.json()) as AccessResponse;
          setHasOs(Boolean(payload.access?.canBuyAgents));
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setHasOs(false);
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  const price = useMemo(() => (product ? lowestPrice(product) : null), [product]);
  const priceLabel = price !== null ? formatUsd(price) : '$29';

  return (
    <section
      aria-labelledby="agent-os-price-title"
      className="mt-10 overflow-hidden rounded-agentos border border-agentos-ink bg-agentos-card"
    >
      <div className="grid gap-6 px-5 py-6 sm:px-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div>
          <p className="text-eyebrow uppercase text-agentos-subtle">Agent OS</p>
          <h2 id="agent-os-price-title" className="mt-2 text-h3 text-agentos-ink">
            {copy.detail.osGateTitle}
          </h2>
          <p className="mt-2 max-w-[620px] text-small leading-[1.6] text-agentos-muted">
            {copy.detail.osGateText}
          </p>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {[copy.detail.osCredits, copy.detail.tiersTitle].map((item) => (
              <li key={item} className="flex items-center gap-1.5 text-meta text-agentos-muted">
                <Check size={13} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col items-start gap-2 lg:items-end">
          <p className="text-h2 tabular-nums text-agentos-ink">
            {priceLabel}
            <span className="text-small font-normal text-agentos-muted"> / {copy.limits.term(30)}</span>
          </p>
          {hasOs === true ? (
            <Link
              href={next}
              className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
            >
              {copy.detail.openDashboard}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setOpen(true)}
              disabled={!product || hasOs === null}
              className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              {copy.detail.buy}
            </button>
          )}
        </div>
      </div>

      <MarketplaceCheckoutModal
        product={open ? product : null}
        copy={copy}
        lang={lang}
        methods={methods}
        onCompleted={() => router.push(next)}
        onClose={() => setOpen(false)}
      />
    </section>
  );
}
