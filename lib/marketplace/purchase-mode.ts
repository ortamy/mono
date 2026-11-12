/**
 * Как продаётся SKU.
 *
 * Большинство агентов живут внутри Agent OS: без живой подписки заказ создать
 * нельзя (`account_access_snapshot.canBuyAgents`), и это правило остаётся.
 *
 * Разовые аудиты (AEO, Web3 Trust, B2A Readiness) продаются отчётом: клиент
 * платит за конкретный прогон, а не за место в ОС. Такой товар должен
 * покупаться без подписки — иначе воронка «бесплатный скан → отчёт» упирается
 * в $29, которые человек не планировал платить.
 *
 * Список — единственный источник правды: его спрашивают серверный гейт заказа,
 * DTO каталога и UI (панель покупки, checkout, подвал сканера). Слаг в четырёх
 * местах сравнивать нельзя: одно место забудут.
 */

export const ONE_TIME_PRODUCT_SLUGS = [
  'aeo-auditor',
  'web3-trust-audit',
  'b2a-readiness-audit',
] as const;

export type OneTimeProductSlug = (typeof ONE_TIME_PRODUCT_SLUGS)[number];

/** Разовая покупка: один отчёт/прогон, без Agent OS. */
export function isOneTimeProduct(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (ONE_TIME_PRODUCT_SLUGS as readonly string[]).includes(slug);
}
