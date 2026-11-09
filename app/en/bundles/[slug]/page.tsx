import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ProductJsonLd } from '@/components/seo/product-json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { ProductPage } from '@/components/storefront/product-page';
import { getCatalogItemBySlug, listCatalog } from '@/lib/marketplace/catalog';
import { pickRelated } from '@/lib/marketplace/related';
import { buildMetadata } from '@/lib/meta';

/** EN-двойник страницы связки. */
export const revalidate = 300;
export const dynamic = 'force-static';

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  const items = await listCatalog();
  return items.filter((item) => item.kind === 'bundle').map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCatalogItemBySlug(slug).catch(() => null);
  if (!product || product.kind !== 'bundle') {
    return { title: 'Bundle not found', robots: { index: false, follow: false } };
  }

  const text = product.copy.en ?? product.copy.ru;

  return buildMetadata({
    title: `${text.name} · agent bundle`,
    description: text.summary,
    path: `/en/bundles/${product.slug}/`,
    languages: {
      ru: `/bundles/${product.slug}/`,
      en: `/en/bundles/${product.slug}/`,
      'x-default': `/bundles/${product.slug}/`,
    },
  });
}

export default async function BundleDetailPageEn({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const product = await getCatalogItemBySlug(slug).catch(() => null);
  if (!product || product.kind !== 'bundle') notFound();

  const all = await listCatalog().catch(() => []);
  const related = pickRelated(all, product);

  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <ProductJsonLd product={product} lang="en" path={`/en/bundles/${product.slug}/`} />
      <main id="main-content">
        <ProductPage
          product={product}
          related={related}
          lang="en"
        />
      </main>
      <SiteFooter lang="en" />
    </div>
  );
}
