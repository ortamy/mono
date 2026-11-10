import type { MarketplaceLang } from '@/components/marketplace/copy';
import { isStubAgent } from '@/lib/agents/types';
import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';
import { canonicalPageUrl } from '@/lib/site';

/**
 * ItemList каталога на странице `/agents`.
 *
 * Каталог переехал с главной на собственную страницу, поэтому сырой HTML именно
 * этой страницы должен перечислять live-агентов и связки: без этого краулер
 * видел бы каталог только после JS. Product/BreadcrumbList остаются на
 * детальных страницах; здесь — именно список с ценами «от».
 *
 * Ноль в каталоге — «цена по запросу», а не бесплатно, поэтому в `offers`
 * попадают только тарифы с ценой > 0.
 */
export function CatalogJsonLd({
  products,
  lang,
}: {
  products: readonly MarketplaceCatalogItem[];
  lang: MarketplaceLang;
}) {
  const items = products.filter((item) => item.kind === 'agent' || item.kind === 'bundle');
  if (items.length === 0) return null;

  // URL каталога, а не главной: `@id` и `url` — адрес, по которому этот список
  // реально отдаётся. Иначе разметка объявляла бы ItemList на странице, где
  // сетки больше нет.
  const catalog = canonicalPageUrl(lang === 'en' ? '/en/agents/' : '/agents/');
  const data = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${catalog}#catalog`,
    name: lang === 'en' ? 'AI agent catalog' : 'Каталог AI-агентов',
    url: catalog,
    numberOfItems: items.length,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    itemListElement: items.map((item, index) => {
      const text = item.copy[lang] ?? item.copy.ru;
      const url = canonicalPageUrl(
        lang === 'en'
          ? `${item.kind === 'bundle' ? '/en/bundles' : '/en/agents'}/${item.slug}`
          : `${item.kind === 'bundle' ? '/bundles' : '/agents'}/${item.slug}`,
      );
      const priced = item.tiers.filter((tier) => tier.isActive && tier.priceUsd > 0);
      // Заглушка стоит в каталоге, но не продаётся: PreOrder честнее InStock,
      // иначе разметка обещала бы покупку, которой нет (`STUB_AGENT_SLUGS`).
      const availability = isStubAgent(item.slug)
        ? 'https://schema.org/PreOrder'
        : 'https://schema.org/InStock';
      return {
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Product',
          '@id': url,
          name: text.name,
          description: text.summary,
          url,
          sku: item.slug,
          ...(priced.length > 0
            ? {
                offers: {
                  '@type': 'AggregateOffer',
                  priceCurrency: 'USD',
                  lowPrice: Math.min(...priced.map((tier) => tier.priceUsd)),
                  highPrice: Math.max(...priced.map((tier) => tier.priceUsd)),
                  offerCount: priced.length,
                  availability,
                  url,
                },
              }
            : {}),
        },
      };
    }),
  };

  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script
      id={`mono-catalog-jsonld-${lang}`}
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
