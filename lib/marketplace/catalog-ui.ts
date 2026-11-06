import type { MarketplaceTier } from './types';
import type { CatalogProductDto, CatalogTierDto } from './api-types';

/**
 * Чистые операции витрины: фильтр, сортировка, цена «от», лимиты.
 *
 * Вынесены из компонентов, чтобы их можно было проверить без React и DOM
 * (в проекте нет testing-library — UI-тесты статические, а логику проверяет
 * `node:test`-подобный раннер `tests/marketplace-ui.test.mts`).
 *
 * Здесь нет текста: любая строка приходит из словаря `components/marketplace/
 * copy.ts`. Это требование i18n — в helper'ах нет ни русских, ни английских
 * подписей, только данные.
 */

export type CatalogSort = 'popular' | 'price-asc' | 'price-desc';

export const CATALOG_SORTS: readonly CatalogSort[] = ['popular', 'price-asc', 'price-desc'];

export interface CatalogFilter {
  query: string;
  category: string | null;
}

/** Нормализация поиска: регистр, лишние пробелы и ё → е. */
export function normalizeQuery(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

/** Категории, которые реально есть в каталоге, в стабильном порядке. */
export function categoryOptions(products: readonly CatalogProductDto[]): string[] {
  const seen = new Set<string>();
  for (const product of products) {
    const category = product.category.trim();
    if (category) seen.add(category);
  }
  // Array.from, а не spread: проект собирается с target es5, где итерация Set
  // через spread требует downlevelIteration.
  return Array.from(seen).sort((left, right) => left.localeCompare(right));
}

/**
 * Поиск по названию, краткому описанию и категории.
 *
 * Ищем по обоим языкам сразу: клиент может быть с русской витрины, но
 * набирать название агента латиницей. Скрывать такой результат — хуже, чем
 * показать лишний.
 */
function matchesQuery(product: CatalogProductDto, query: string): boolean {
  if (!query) return true;
  const haystack = [
    product.copy.ru.name,
    product.copy.en.name,
    product.copy.ru.summary,
    product.copy.en.summary,
    product.category,
    product.slug,
  ]
    .join(' ')
    .toLowerCase()
    .replace(/ё/g, 'е');
  return haystack.includes(query);
}

export function filterProducts(
  products: readonly CatalogProductDto[],
  filter: CatalogFilter,
): CatalogProductDto[] {
  const query = normalizeQuery(filter.query);
  return products.filter(
    (product) =>
      (!filter.category || product.category === filter.category) && matchesQuery(product, query),
  );
}

/**
 * Самая низкая НАЗНАЧЕННАЯ цена среди тарифов; null — цен нет ни у одного.
 *
 * Ноль означает «цена не утверждена» и печатается как «По запросу», поэтому в
 * минимум он не попадает: иначе товар за $99 показывал бы «от $0», а сортировка
 * по цене ставила бы неоценённые товары первыми. Товары без цен уходят в конец
 * списка в обоих направлениях сортировки.
 */
export function lowestPrice(product: CatalogProductDto): number | null {
  const priced = product.tiers.filter((tier) => tier.priceUsd > 0);
  if (priced.length === 0) return null;
  return priced.reduce<number>(
    (min, tier) => (tier.priceUsd < min ? tier.priceUsd : min),
    priced[0].priceUsd,
  );
}

/**
 * Минимальная НАЗНАЧЕННАЯ цена по всему каталогу; null — платных тарифов нет.
 *
 * Нужна hero-бейджу «от $49»: цифра считается из того же каталога, который
 * показывает витрина, поэтому бейдж не устаревает после правки прайса. Битые и
 * нулевые цены (ноль — «по запросу») в минимум не попадают, как и в
 * `lowestPrice`, — иначе обещание «от $0» было бы ложью.
 */
export function lowestCatalogPrice(
  products: readonly { tiers: readonly { priceUsd: number; isActive?: boolean }[] }[],
): number | null {
  let min: number | null = null;

  for (const product of products) {
    for (const tier of product.tiers) {
      if (tier.isActive === false) continue;
      if (!Number.isFinite(tier.priceUsd) || tier.priceUsd <= 0) continue;
      if (min === null || tier.priceUsd < min) min = tier.priceUsd;
    }
  }

  return min;
}

/** Самая выгодная (минимальная) цена для карточки и сортировки. */
export function sortProducts(
  products: readonly CatalogProductDto[],
  sort: CatalogSort,
): CatalogProductDto[] {
  const items = [...products];
  if (sort === 'price-asc' || sort === 'price-desc') {
    const sign = sort === 'price-asc' ? 1 : -1;
    return items.sort((left, right) => {
      const a = lowestPrice(left);
      const b = lowestPrice(right);
      // Товары без назначенной цены — в конец списка, а не в начало «бесплатных».
      if (a === null && b === null) return left.slug.localeCompare(right.slug);
      if (a === null) return 1;
      if (b === null) return -1;
      if (a !== b) return (a - b) * sign;
      return left.slug.localeCompare(right.slug);
    });
  }

  // «Популярные»: выпущенные вперёд (featured), затем по slug — стабильно
  // между рендерами, чтобы карточки не прыгали после refetch.
  return items.sort((left, right) => {
    if (left.featured !== right.featured) return left.featured ? -1 : 1;
    return left.slug.localeCompare(right.slug);
  });
}

export function filterAndSort(
  products: readonly CatalogProductDto[],
  filter: CatalogFilter,
  sort: CatalogSort,
): CatalogProductDto[] {
  return sortProducts(filterProducts(products, filter), sort);
}

/** Цена одной строкой: «$5,000» — деньги в долларах, без копеек. */
export function formatUsd(priceUsd: number): string {
  const value = Number.isFinite(priceUsd) && priceUsd > 0 ? Math.round(priceUsd) : 0;
  return `$${value.toLocaleString('en-US')}`;
}

/**
 * Цена с копейками — для checkout-а, где скидка 50% даёт $124.50.
 *
 * Округление до цента: `toFixed` на больших суммах даёт артефакты binary
 * floating point, поэтому сначала округляем, потом форматируем.
 */
export function formatUsdCents(priceUsd: number): string {
  const value = Number.isFinite(priceUsd) && priceUsd > 0 ? Math.round(priceUsd * 100) / 100 : 0;
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Платный ли тариф. Ноль — «цена по запросу»: владелец ещё не утвердил прайс,
 * и печатать «$0» вместо цены было бы ложью.
 */
export function tierHasPrice(tier: CatalogTierDto): boolean {
  return Number.isFinite(tier.priceUsd) && tier.priceUsd > 0;
}

/** Доступные тарифы в каноническом порядке (standard → super-smart). */
const TIER_ORDER: readonly MarketplaceTier[] = ['standard', 'mindful', 'super-smart'];

export function orderedTiers<T extends { tier: MarketplaceTier }>(tiers: readonly T[]): T[] {
  return [...tiers].sort((left, right) => TIER_ORDER.indexOf(left.tier) - TIER_ORDER.indexOf(right.tier));
}

export interface TierLimitRow {
  /** Ключ лимита: по нему словарь подбирает подпись. */
  key: 'runs' | 'pages' | 'modes' | 'artifacts' | 'safetyRuns';
  /** Число или null (безлимит). Для списков — количество. */
  value: number | null;
  /** Сырые значения для подстановки в подпись. */
  items?: string[];
}

/**
 * Лимиты тарифа строками для карточки тарифа.
 *
 * `null` — безлимит, `0` — «не входит». Показываем только осмысленные строки:
 * тариф, у которого нет артефактов, не должен печатать пустой список.
 */
export function tierLimitRows(tier: CatalogTierDto): TierLimitRow[] {
  const rows: TierLimitRow[] = [{ key: 'runs', value: tier.limits.runsPerMonth }];

  if (typeof tier.limits.safetyRunsPerDay === 'number' || tier.limits.safetyRunsPerDay === null) {
    rows.push({ key: 'safetyRuns', value: tier.limits.safetyRunsPerDay ?? null });
  }
  if (typeof tier.limits.maxPagesPerRun === 'number' || tier.limits.maxPagesPerRun === null) {
    rows.push({ key: 'pages', value: tier.limits.maxPagesPerRun ?? null });
  }
  if (tier.limits.modes.length > 0) {
    rows.push({ key: 'modes', value: tier.limits.modes.length, items: tier.limits.modes });
  }
  if (tier.limits.artifacts.length > 0) {
    rows.push({ key: 'artifacts', value: tier.limits.artifacts.length, items: tier.limits.artifacts });
  }

  return rows;
}

/**
 * Доля израсходованной квоты: 0..1. null — квоту нельзя посчитать
 * (безлимит или нет данных о расходе).
 */
export function usageRatio(usedRuns: number, limitRuns: number | null): number | null {
  if (limitRuns === null || limitRuns <= 0) return null;
  if (!Number.isFinite(usedRuns) || usedRuns < 0) return null;
  return Math.min(1, usedRuns / limitRuns);
}

/** Остаток дней до окончания. null — бессрочно; отрицательное — истёк. */
export function daysLeft(expiresAt: string | null, now: number = Date.now()): number | null {
  if (!expiresAt) return null;
  const parsed = Date.parse(expiresAt);
  if (!Number.isFinite(parsed)) return null;
  return Math.ceil((parsed - now) / 86_400_000);
}

/** Дата в формате локали витрины; null — бессрочно. */
export function formatDate(iso: string | null, lang: 'ru' | 'en'): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(parsed));
}

/**
 * Бейдж NEW: товар опубликован меньше 30 дней назад.
 *
 * Дата битая или отсутствует — бейджа нет: «новинка» не должна появляться
 * из-за ошибки данных.
 */
export function isNewProduct(
  createdAt: string | null | undefined,
  now: number = Date.now(),
  windowDays = 30,
): boolean {
  if (!createdAt) return false;
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) return false;
  const age = now - parsed;
  // Будущая дата — тоже ошибка данных, а не «самый новый товар».
  return age >= 0 && age < windowDays * 86_400_000;
}
