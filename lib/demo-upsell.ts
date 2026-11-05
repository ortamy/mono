/**
 * Коммерческий адрес для плашки на демо-сайте.
 *
 * Демо (`/demo/*`) — песочница: клиент смотрит, как выглядит сайт с
 * AI-сотрудником, но купить с него нечего. Продажа живёт на отраслевых
 * лендингах `/for-*`, и плашка внизу демо обязана вести туда, а не на витрину
 * демо и не на форму без сегмента.
 *
 * Маппинг явный, потому что отрасль в URL демо и коммерческая страница
 * называются по-разному (`hotel` → `/for-hotels`, `dental-house` →
 * `/for-dental`). Демо без собственного коммерческого лендинга ведут на общую
 * продающую страницу AI-агентов: это честнее, чем «узнать подробнее» без
 * адресата.
 */

const LANDING_BY_DEMO: Readonly<Record<string, string>> = {
  'dental-house': '/for-dental',
  hotel: '/for-hotels',
  'hotel-support': '/for-hotels',
  legal: '/for-legal',
};

/** Куда ведёт плашка, если у демо нет отдельной отраслевой страницы. */
export const DEMO_UPSELL_FALLBACK = '/ai-agents';

/** Путь коммерческого лендинга для slug демо-сайта. */
export function demoUpsellHref(slug: string): string {
  return LANDING_BY_DEMO[slug] ?? DEMO_UPSELL_FALLBACK;
}
