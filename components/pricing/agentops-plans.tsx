'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check } from 'lucide-react';

import { MarketplaceCheckoutModal } from '@/components/marketplace/checkout-modal';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import { useLanguage } from '@/components/i18n/language-provider';
import { AGENTOPS_PLANS, type AgentOpsPlanId } from '@/lib/agentops/plans';
import type {
  CatalogProductDto,
  CatalogResponse,
  CheckoutMethodsDto,
} from '@/lib/marketplace/api-types';
import { cn } from '@/lib/utils';

/**
 * AgentOps на /pricing: три платных тарифа одной полосой.
 *
 * Почему компонент отдельный от `OsPurchaseCard`: OS — обязательная база
 * кабинета, AgentOps — самостоятельная подписка на телеметрию API. Смешивать
 * их в одну карточку значит снова объяснять клиенту, что он покупает.
 *
 * Цены и лимиты берутся из `AGENTOPS_PLANS` (зеркало миграции 132), а сам
 * checkout — из общего каталога: продукт ищется по `slug`, поэтому данные
 * (цена, срок, tier) остаются в `marketplace_products/tiers`, а не в вёрстке.
 * Если миграция 132 ещё не применена, секция просто не рендерится.
 */

const COPY = {
  ru: {
    eyebrow: 'AgentOps',
    title: 'Дашборд для тех, чьи API вызывают агенты',
    lead: 'Кто из агентов приходит, где ломается и сколько приносит. Данные — из ваших событий, без кошельков и персональных данных.',
    buy: 'Купить',
    perMonth: 'в месяц',
    pilot: 'Free-план для пилотов — по запросу в поддержку.',
    openConsole: 'Открыть консоль',
    limits: {
      events: (value: string) => `${value} событий/мес`,
      projects: (value: number) => `${value} ${value === 1 ? 'проект' : value < 5 ? 'проекта' : 'проектов'}`,
      retention: (value: number) => `хранение ${value} дн.`,
      statusPage: 'Status Page',
    },
  },
  en: {
    eyebrow: 'AgentOps',
    title: 'A dashboard for APIs called by agents',
    lead: 'Which agents arrive, where they break and what they bring in. Built from your events, without wallets or personal data.',
    buy: 'Buy',
    perMonth: 'per month',
    pilot: 'Free plan for pilots is available on request.',
    openConsole: 'Open console',
    limits: {
      events: (value: string) => `${value} events/mo`,
      projects: (value: number) => `${value} ${value === 1 ? 'project' : 'projects'}`,
      retention: (value: number) => `${value}-day retention`,
      statusPage: 'Status Page',
    },
  },
} as const;

const PAID_PLANS: AgentOpsPlanId[] = ['starter', 'growth', 'scale'];

function compact(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)} млн`;
  }
  if (value >= 1_000) return `${Math.round(value / 1000)} 000`;
  return String(value);
}

function compactEn(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (value >= 1_000) return `${Math.round(value / 1000)}k`;
  return String(value);
}

export function AgentOpsPlans({ lang }: { lang: MarketplaceLang }) {
  const router = useRouter();
  const { lang: uiLang } = useLanguage();
  const copy = COPY[lang === 'ru' ? 'ru' : 'en'];
  const checkoutCopy = marketplaceCopy(uiLang);

  const [products, setProducts] = useState<CatalogProductDto[] | null>(null);
  const [methods, setMethods] = useState<CheckoutMethodsDto | undefined>(undefined);
  const [selected, setSelected] = useState<CatalogProductDto | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch('/api/marketplace/catalog/', {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        });
        if (!response.ok) return;
        const payload = (await response.json()) as CatalogResponse;
        if (!payload.ok || !Array.isArray(payload.products)) return;
        setProducts(payload.products.filter((item) => item.slug.indexOf('agentops-') === 0));
        if (payload.methods) setMethods(payload.methods);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setProducts([]);
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  const bySlug = useMemo(() => {
    const map: Record<string, CatalogProductDto> = {};
    (products ?? []).forEach((product) => {
      map[product.slug] = product;
    });
    return map;
  }, [products]);

  // Каталог не загружен или планов ещё нет (миграция 132 не применена) — секции нет.
  if (!products || products.length === 0) return null;

  return (
    <section aria-labelledby="agentops-pricing-title" className="mt-14">
      <div className="max-w-[720px]">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.eyebrow}</p>
        <h2 id="agentops-pricing-title" className="mt-2 text-h3 text-agentos-ink">
          {copy.title}
        </h2>
        <p className="mt-2 text-small leading-[1.65] text-agentos-muted">{copy.lead}</p>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {PAID_PLANS.map((id) => {
          const plan = AGENTOPS_PLANS[id];
          const product = bySlug[plan.sku] ?? null;
          const featured = id === 'growth';
          const events = lang === 'ru' ? compact(plan.limits.eventsPerMonth) : compactEn(plan.limits.eventsPerMonth);

          return (
            <div
              key={id}
              className={cn(
                'flex flex-col rounded-agentos border bg-agentos-card p-5',
                featured ? 'border-agentos-ink' : 'border-agentos-line',
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-small font-semibold text-agentos-ink">{plan.name}</h3>
                {featured ? (
                  <span className="rounded-[4px] border border-agentos-line bg-agentos-soft px-1.5 py-[1px] text-[9.5px] uppercase tracking-[0.06em] text-agentos-subtle">
                    {lang === 'ru' ? 'Популярный' : 'Popular'}
                  </span>
                ) : null}
              </div>

              <p className="mt-3 text-h2 tabular-nums text-agentos-ink">
                ${plan.priceUsd}
                <span className="text-small font-normal text-agentos-muted"> / {copy.perMonth}</span>
              </p>

              <ul className="mt-4 flex-1 space-y-2">
                {[
                  copy.limits.events(events),
                  copy.limits.projects(plan.limits.projects),
                  copy.limits.retention(plan.limits.retentionDays),
                  ...(plan.limits.statusPages ? [copy.limits.statusPage] : []),
                ].map((item) => (
                  <li key={item} className="flex items-start gap-1.5 text-meta leading-[1.5] text-agentos-muted">
                    <Check size={13} strokeWidth={2} className="mt-[2px] shrink-0 text-agentos-ink" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => product && setSelected(product)}
                disabled={!product}
                className={cn(
                  'mt-5 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-control px-4 text-ui font-medium transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:opacity-50',
                  featured
                    ? 'bg-agentos-ink text-agentos-inverseInk hover:opacity-85'
                    : 'border border-agentos-line bg-agentos-bg text-agentos-ink hover:bg-agentos-soft',
                )}
              >
                {copy.buy}
              </button>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-meta text-agentos-subtle">{copy.pilot}</p>

      <Link
        href="/agentops"
        className="mt-3 inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
      >
        {copy.openConsole}
        <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
      </Link>

      <MarketplaceCheckoutModal
        product={selected}
        copy={checkoutCopy}
        lang={uiLang}
        methods={methods}
        onCompleted={() => router.push('/dashboard')}
        onClose={() => setSelected(null)}
      />
    </section>
  );
}
