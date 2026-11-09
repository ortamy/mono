import type { MarketplaceCatalogItem } from './types';

/**
 * Похожие товары для детальной страницы.
 *
 * Приоритет: та же категория → тот же kind → остальные. Подписка `os-base` в
 * рекомендации не попадает: это не агент и не связка, у неё своя карточка на
 * /pricing. Список ограничен тремя, чтобы сетка не превращалась в второй каталог.
 */
export function pickRelated(
  all: readonly MarketplaceCatalogItem[],
  current: MarketplaceCatalogItem,
  limit = 3,
): MarketplaceCatalogItem[] {
  const pool = all.filter(
    (item) =>
      item.slug !== current.slug &&
      item.kind !== 'subscription' &&
      item.kind !== 'service',
  );

  return pool
    .map((item) => {
      let score = 0;
      if (item.category === current.category) score += 2;
      if (item.kind === current.kind) score += 1;
      return { item, score };
    })
    .sort((left, right) => right.score - left.score || left.item.sortOrder - right.item.sortOrder)
    .slice(0, limit)
    .map(({ item }) => item);
}
