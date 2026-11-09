import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ProductJsonLd } from '@/components/seo/product-json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { ProductPage } from '@/components/storefront/product-page';
import { getCatalogItemBySlug, listCatalog } from '@/lib/marketplace/catalog';
import { pickRelated } from '@/lib/marketplace/related';
import { buildMetadata } from '@/lib/meta';

/**
 * Страница агента `/agents/[slug]`.
 *
 * RSC: товар, цены и JSON-LD в сыром HTML. Источник — тот же `catalog.ts`, что
 * у витрины и API; второго loader'а нет. Черновик/архив отдаёт 404, а не 301:
 * товара нет, а не «переехал».
 *
 * `force-static` + ISR: известные live-агенты собираются на билде, новый товар
 * доезжает через revalidate. Если БД на билде недоступна, каталог падает в
 * файловый seed — страница не должна валить сборку.
 */
export const revalidate = 300;
export const dynamic = 'force-static';

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  const items = await listCatalog();
  return items.filter((item) => item.kind === 'agent').map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCatalogItemBySlug(slug).catch(() => null);
  if (!product || product.kind !== 'agent') {
    return { title: 'Агент не найден', robots: { index: false, follow: false } };
  }

  const text = product.copy.ru;
  const fromPrice = product.tiers
    .filter((tier) => tier.isActive && tier.priceUsd > 0)
    .reduce<number | null>(
      (min, tier) => (min === null || tier.priceUsd < min ? tier.priceUsd : min),
      null,
    );
  const priceLabel = fromPrice !== null ? ` — от $${fromPrice}` : '';

  return buildMetadata({
    title: `${text.name}${priceLabel} · AI-агент`,
    description: text.summary,
    path: `/agents/${product.slug}/`,
    languages: {
      ru: `/agents/${product.slug}/`,
      en: `/en/agents/${product.slug}/`,
      'x-default': `/agents/${product.slug}/`,
    },
  });
}

export default async function AgentDetailPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const product = await getCatalogItemBySlug(slug).catch(() => null);
  if (!product || product.kind !== 'agent') notFound();

  const all = await listCatalog().catch(() => []);
  const related = pickRelated(all, product);

  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <ProductJsonLd product={product} lang="ru" path={`/agents/${product.slug}/`} />
      <main id="main-content">
        <ProductPage
          product={product}
          related={related}
          lang="ru"
        />
      </main>
      <SiteFooter lang="ru" />
    </div>
  );
}
