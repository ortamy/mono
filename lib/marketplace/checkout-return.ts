/**
 * Возврат в checkout после входа.
 *
 * Гость нажимает «Купить», упирается в 401 и уходит на `/login`. После входа он
 * обязан попасть не просто на карточку, а в уже открытую модалку с тем же
 * тарифом: иначе покупка теряется на повторном клике «Купить».
 *
 * Флаг живёт в query, а не в localStorage: ссылка самодостаточна (её можно
 * открыть в другой вкладке), не переживает закрытие браузера и не требует
 * синхронизации между вкладками. Значения — только `checkout=open` и `tier`;
 * чужих параметров (`?site=`, UTM) мы не трогаем.
 *
 * Флаг ставит только checkout разового товара (AEO-аудитор) и читает только
 * панель покупки на карточке товара — остальные страницы и SKU возвращаются на
 * свой URL, как раньше.
 */

/** Параметр «открыть checkout» в возврате после входа. */
export const CHECKOUT_RESUME_PARAM = 'checkout';
/** Параметр выбранного тарифа: модалка должна открыться на нём, а не на дефолте. */
export const CHECKOUT_TIER_PARAM = 'tier';
/** Единственное значение флага: его отсутствие — обычный возврат на страницу. */
export const CHECKOUT_RESUME_VALUE = 'open';

/**
 * Добавить флаг возврата в checkout к `returnTo` (`pathname + search`).
 *
 * Существующие параметры сохраняются: в карточке живёт `?site=` (префилл
 * сканера), и терять его после входа нельзя.
 */
export function checkoutResumeHref(returnTo: string, tier: string): string {
  const [path, search = ''] = returnTo.split('?');
  const params = new URLSearchParams(search);
  params.set(CHECKOUT_RESUME_PARAM, CHECKOUT_RESUME_VALUE);
  if (tier) params.set(CHECKOUT_TIER_PARAM, tier);
  return `${path}?${params.toString()}`;
}

/** Прочитать флаг возврата. Мусор и чужие значения — обычный путь. */
export function parseCheckoutResume(search: string): { open: boolean; tier: string | null } {
  const params = new URLSearchParams(search);
  return {
    open: params.get(CHECKOUT_RESUME_PARAM) === CHECKOUT_RESUME_VALUE,
    tier: params.get(CHECKOUT_TIER_PARAM),
  };
}

/**
 * Убрать флаг из query после открытия модалки.
 *
 * Возвращает только оставшиеся параметры (без `?`): перезагрузка страницы не
 * должна открывать checkout второй раз, а `?site=` и прочие параметры остаются.
 */
export function stripCheckoutResume(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(CHECKOUT_RESUME_PARAM);
  params.delete(CHECKOUT_TIER_PARAM);
  return params.toString();
}
