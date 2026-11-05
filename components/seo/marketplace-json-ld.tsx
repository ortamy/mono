import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';
import { CANONICAL_HOST } from '@/lib/site';

/**
 * Schema.org разметка витрины агентов.
 *
 * Каталог читается на клиенте (`CatalogBrowser` → `/api/marketplace/catalog`),
 * поэтому для AI-краулеров и поисковиков без JS на сервере строится отдельный
 * ItemList из тех же данных: название, описание, категория и цены тарифов.
 * Без этого в сыром HTML витрины не было ни одного товара — только hero и
 * скелетоны каталога.
 *
 * `Product.offers` — AggregateOffer только по тарифам с назначенной ценой:
 * ноль в каталоге означает «цена по запросу», а не бесплатно, и публиковать
 * его как $0 в структурированных данных было бы ложью.
 *
 * URL товара — якорь `#slug` на странице витрины. У товаров нет отдельного
 * маршрута, а карточка получает тот же id (components/marketplace/product-card.tsx),
 * поэтому якорь открывает нужный товар после гидратации.
 *
 * Экранируем «<» при сериализации: иначе значение с тегом в данных способно
 * закрыть тег script и сломать страницу.
 */
function renderJsonLd(id: string, data: unknown) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return <script id={id} type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

/** Канонический путь витрины для каждого языка. */
const PAGE_PATH: Record<MarketplaceLang, string> = {
  ru: '/marketplace/',
  en: '/en/marketplace/',
};

interface MarketplaceJsonLdProps {
  lang: MarketplaceLang;
  products: readonly MarketplaceCatalogItem[];
}

export function MarketplaceJsonLd({ lang, products }: MarketplaceJsonLdProps) {
  if (products.length === 0) return null;

  const copy = marketplaceCopy(lang);
  const pageUrl = `${CANONICAL_HOST}${PAGE_PATH[lang]}`;

  /** Товар в терминах Schema.org: один Product на карточку каталога. */
  const productNodes = products.map((product) => {
    const text = product.copy[lang] ?? product.copy.ru;
    const productUrl = `${pageUrl}#${product.slug}`;
    const pricedTiers = product.tiers.filter((tier) => tier.isActive && tier.priceUsd > 0);
    const category = copy.catalog.categories[product.category] ?? product.category;

    return {
      '@type': 'Product',
      '@id': productUrl,
      name: text.name,
      description: text.description || text.summary,
      url: productUrl,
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
                url: productUrl,
              })),
            },
          }
        : {}),
    };
  });

  return renderJsonLd(`mono-marketplace-jsonld-${lang}`, {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemList',
        '@id': `${pageUrl}#catalog`,
        name: copy.meta.title,
        description: copy.meta.description,
        url: pageUrl,
        numberOfItems: products.length,
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        itemListElement: products.map((product, index) => {
          const text = product.copy[lang] ?? product.copy.ru;
          const productUrl = `${pageUrl}#${product.slug}`;
          return {
            '@type': 'ListItem',
            position: index + 1,
            item: { '@type': 'Product', '@id': productUrl, name: text.name, url: productUrl },
          };
        }),
      },
      ...productNodes,
    ],
  });
}
