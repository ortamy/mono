import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';
import { canonicalPageUrl } from '@/lib/site';

/**
 * Schema.org разметка детальной страницы SKU.
 *
 * Product + Offer/AggregateOffer + BreadcrumbList. Цены берём только у активных
 * тарифов с назначенной ценой: ноль в каталоге означает «по запросу», а не
 * бесплатно, и публиковать его как $0 было бы ложью.
 *
 * `url` — канонический URL страницы, а не якорь витрины: с Шага 5 у товара
 * появился собственный маршрут. «<» экранируется при сериализации, иначе
 * значение из copy может закрыть тег script.
 */
function renderJsonLd(id: string, data: unknown) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return <script id={id} type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

export function ProductJsonLd({
  product,
  lang,
  path,
}: {
  product: MarketplaceCatalogItem;
  lang: MarketplaceLang;
  path: string;
}) {
  const text = product.copy[lang] ?? product.copy.ru;
  const copy = marketplaceCopy(lang);
  const url = canonicalPageUrl(path);
  const category = copy.catalog.categories[product.category] ?? product.category;
  const pricedTiers = product.tiers.filter((tier) => tier.isActive && tier.priceUsd > 0);

  const productNode: Record<string, unknown> = {
    '@type': 'Product',
    '@id': url,
    name: text.name,
    description: text.description || text.summary,
    url,
    sku: product.slug,
    category,
    brand: { '@type': 'Brand', name: 'mono.' },
    ...(pricedTiers.length > 0
      ? {
          offers: {
            '@type': 'AggregateOffer',
            priceCurrency: 'USD',
            lowPrice: Math.min(...pricedTiers.map((tier) => tier.priceUsd)),
            highPrice: Math.max(...pricedTiers.map((tier) => tier.priceUsd)),
            offerCount: pricedTiers.length,
            availability: 'https://schema.org/InStock',
            offers: pricedTiers.map((tier) => ({
              '@type': 'Offer',
              name: tier.title,
              price: tier.priceUsd,
              priceCurrency: 'USD',
              availability: 'https://schema.org/InStock',
              url,
            })),
          },
        }
      : {}),
    ...(product.kind === 'bundle' && (product.bundleItems?.length ?? 0) > 0
      ? {
          isRelatedTo: (product.bundleItems ?? []).map((item) => ({
            '@type': 'Product',
            name: item.name[lang] ?? item.name.ru,
            url: canonicalPageUrl(lang === 'en' ? `/en/agents/${item.slug}` : `/agents/${item.slug}`),
          })),
        }
      : {}),
  };

  return renderJsonLd(`mono-product-jsonld-${product.slug}-${lang}`, {
    '@context': 'https://schema.org',
    '@graph': [
      productNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: copy.detail.breadcrumbHome,
            item: canonicalPageUrl(lang === 'en' ? '/en' : '/'),
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: copy.detail.breadcrumbCatalog,
            item: canonicalPageUrl(lang === 'en' ? '/en' : '/'),
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: text.name,
            item: url,
          },
        ],
      },
    ],
  });
}
