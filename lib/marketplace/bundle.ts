import { intelligenceRank } from '@/lib/agents/intelligence';

import {
  installIsUsable,
  type AccountInstalledAgent,
  type MarketplaceBundleItem,
  type MarketplaceBundleSnapshotItem,
  type MarketplaceTier,
} from './types';

/**
 * Правила связки как чистые функции.
 *
 * Здесь нет Supabase, `node:*` и React: всё, что определяет «можно ли продать
 * связку», «что именно выдадим» и «что делать, если компонент уже куплен»,
 * проверяется тестом без базы. Роуты и `activate.ts` только читают данные и
 * вызывают эти функции — иначе правила расползаются по трём файлам и
 * расходятся в трактовке.
 */

/** Связка из одного компонента — это агент со скидкой, а не связка. */
export const BUNDLE_MIN_COMPONENTS = 2;

/**
 * Промокоды на связки (решение D3).
 *
 * Скидка −15% уже внутри цены тарифа, а `DENTAL50` даёт ещё −50%: суммарно
 * −57.5% и почти нулевая маржа. Пока маржа важнее промо-акции, флаг выключает
 * применение кода на связках целиком. Переключение — здесь, одно место.
 */
export const BUNDLE_PROMO_ALLOWED = false;

export type BundleInvalidReason = 'empty' | 'single' | 'nested' | 'duplicate' | 'inactive';

export type BundleValidation =
  | { ok: true; items: MarketplaceBundleItem[] }
  | { ok: false; reason: BundleInvalidReason };

/**
 * Можно ли продавать связку по её составу.
 *
 * `allowInactive` — путь вебхука: счёт уже выставлен, деньги могут прийти даже
 * если компонент успели снять с продажи. Доступ обязан быть выдан (политика
 * «деньги → доступ»), поэтому проверка статуса там отключена.
 */
export function validateBundleItems(
  items: readonly MarketplaceBundleItem[],
  options: { allowInactive?: boolean } = {},
): BundleValidation {
  if (items.length === 0) return { ok: false, reason: 'empty' };
  if (items.length < BUNDLE_MIN_COMPONENTS) return { ok: false, reason: 'single' };

  const seen = new Set<string>();
  for (const item of items) {
    if (!item.productId || !item.slug) return { ok: false, reason: 'empty' };
    if (seen.has(item.productId)) return { ok: false, reason: 'duplicate' };
    seen.add(item.productId);
    // Вложенная связка запрещена схемой (103) и здесь: иначе выдача станет
    // рекурсивной, а снимок заказа перестанет быть плоским.
    if (item.kind !== 'agent') return { ok: false, reason: 'nested' };
    if (!options.allowInactive && item.status !== 'live') return { ok: false, reason: 'inactive' };
  }

  return { ok: true, items: items.slice().sort((left, right) => left.position - right.position) };
}

export interface BundleSavings {
  listTotalUsd: number;
  saveUsd: number;
  savePercent: number;
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/** Сумма Standard-цен компонентов — «сколько стоит по отдельности». */
export function bundleListTotalUsd(items: readonly MarketplaceBundleItem[]): number {
  return roundMoney(items.reduce((sum, item) => sum + (Number.isFinite(item.priceUsd) ? item.priceUsd : 0), 0));
}

/**
 * Экономия связки. null — экономии нет или она отрицательная.
 *
 * Отрицательная экономия означает, что связка дороже суммы компонентов:
 * показывать такое как «выгоду» нельзя, поэтому витрина не получает объект
 * `bundle` вовсе.
 */
export function bundleSavings(
  items: readonly MarketplaceBundleItem[],
  standardPriceUsd: number,
): BundleSavings | null {
  const listTotalUsd = bundleListTotalUsd(items);
  const price = roundMoney(standardPriceUsd);
  if (listTotalUsd <= 0 || price <= 0 || price >= listTotalUsd) return null;

  const saveUsd = roundMoney(listTotalUsd - price);
  return {
    listTotalUsd,
    saveUsd,
    savePercent: Math.round((saveUsd / listTotalUsd) * 100),
  };
}

/** Снимок состава для заказа: без цен, с тарифом на каждую позицию. */
export function buildItemsSnapshot(
  items: readonly MarketplaceBundleItem[],
  tier: MarketplaceTier,
): MarketplaceBundleSnapshotItem[] {
  return items
    .slice()
    .sort((left, right) => left.position - right.position)
    .map((item) => ({
      productId: item.productId,
      slug: item.slug,
      tier,
      position: item.position,
      name: { ru: item.name.ru, en: item.name.en },
    }));
}

export interface BundleConflict {
  slug: string;
  tier: MarketplaceTier;
  expiresAt: string | null;
}

/**
 * Активный компонент у аккаунта.
 *
 * Правило D11: если у клиента уже есть любой агент из связки, покупка
 * блокируется. Пропорциональный пересчёт и доплата за апгрейд — отдельная
 * биллинговая фаза; без неё клиент заплатил бы полную цену связки и получил
 * один компонент.
 */
/**
 * Мешает ли установка новой покупке.
 *
 * `active` с живым сроком — да. Истёкшая по дате или статусу — нет.
 * `suspended` и `revoked` — административное состояние: покупка не должна
 * молча его отменять, иначе отзыв за абьюз обходится новой оплатой.
 */
function installBlocksPurchase(install: AccountInstalledAgent, now: number): boolean {
  if (install.status === 'expired') return false;
  if (install.status === 'active') return installIsUsable(install, now);
  return true;
}

export function bundleOwnershipConflict(
  installs: readonly AccountInstalledAgent[],
  items: readonly Pick<MarketplaceBundleItem, 'productId' | 'slug'>[],
  now: number = Date.now(),
): BundleConflict | null {
  const byProduct = new Map(installs.map((install) => [install.productId, install]));

  for (const item of items) {
    const install = byProduct.get(item.productId);
    if (!install) continue;
    if (!installBlocksPurchase(install, now)) continue;
    return { slug: item.slug, tier: install.tier, expiresAt: install.expiresAt };
  }

  return null;
}

/** Активна ли уже сама связка: продление — отдельный сценарий, не эта покупка. */
export function ownBundleInstall(
  installs: readonly AccountInstalledAgent[],
  bundleProductId: string,
  now: number = Date.now(),
): AccountInstalledAgent | null {
  const install = installs.find((item) => item.productId === bundleProductId) ?? null;
  if (!install || !installBlocksPurchase(install, now)) return null;
  return install;
}

export type BundleInstallAction = 'create' | 'extend' | 'upgrade' | 'skip' | 'conflict';

export interface BundleInstallPlan {
  action: BundleInstallAction;
  /** Тариф, который будет записан в установку. */
  tier: MarketplaceTier;
  /** Единый срок связки; никогда не короче уже оплаченного. null — бессрочно. */
  expiresAt: string | null;
  /**
   * true — установка уже была оплачена (этим или другим заказом), поэтому
   * `order_id`/`payment_id`/`bundle_product_id` существующей строки
   * перезаписывать нельзя.
   */
  preserveOwner: boolean;
}

export interface BundleInstallPlanInput {
  existing: AccountInstalledAgent | null;
  /** Тариф заказанной связки. */
  tier: MarketplaceTier;
  /** Срок, зафиксированный заказом в `grant_expires_at`. null — бессрочно. */
  expiresAt: string | null;
  now?: number;
}

/** Максимум двух сроков; null — бессрочно и потому «позже» любого. */
function laterExpiry(left: string | null, right: string | null): string | null {
  if (left === null || right === null) return null;
  const leftAt = Date.parse(left);
  const rightAt = Date.parse(right);
  if (!Number.isFinite(leftAt)) return right;
  if (!Number.isFinite(rightAt)) return left;
  return leftAt >= rightAt ? left : right;
}

/**
 * Что делать с установкой компонента при выдаче связки.
 *
 * Инварианты: не понижать тариф, не сокращать оплаченный срок, не
 * перезаписывать происхождение чужой (купленной отдельно) установки.
 * Отозванную или приостановленную установку выдача не «чинит» молча — это
 * конфликт для человека: иначе отзыв за абьюз отменялся бы оплатой.
 */
export function bundleInstallPlan(input: BundleInstallPlanInput): BundleInstallPlan {
  const now = input.now ?? Date.now();
  const target = input.expiresAt;

  if (!input.existing) {
    return { action: 'create', tier: input.tier, expiresAt: target, preserveOwner: false };
  }

  const existing = input.existing;

  if (existing.status === 'revoked' || existing.status === 'suspended') {
    return {
      action: 'conflict',
      tier: existing.tier,
      expiresAt: existing.expiresAt,
      preserveOwner: true,
    };
  }

  if (!installIsUsable(existing, now)) {
    // Истёкшая установка — это новая покупка, но срок не может быть короче
    // уже оплаченного (страховка от часовых поясов и ручных правок).
    return {
      action: 'create',
      tier: input.tier,
      expiresAt: laterExpiry(existing.expiresAt, target),
      preserveOwner: false,
    };
  }

  const existingRank = intelligenceRank(existing.tier);
  const orderRank = intelligenceRank(input.tier);
  const merged = laterExpiry(existing.expiresAt, target);

  if (existingRank > orderRank) {
    return { action: 'skip', tier: existing.tier, expiresAt: merged, preserveOwner: true };
  }
  if (existingRank < orderRank) {
    return { action: 'upgrade', tier: input.tier, expiresAt: merged, preserveOwner: true };
  }
  return { action: 'extend', tier: existing.tier, expiresAt: merged, preserveOwner: true };
}
