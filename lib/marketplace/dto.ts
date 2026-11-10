import { isStubAgent } from '../agents/types';

import { bundleSavings } from './bundle';
import type { CatalogProductDto } from './api-types';
import { isOneTimeProduct } from './purchase-mode';
import type { MarketplaceCatalogItem } from './types';

/**
 * Единственный маппинг внутренней карточки каталога в публичный DTO.
 *
 * До этого он жил внутри `GET /api/marketplace/catalog`, а страница товара
 * нуждалась в том же объекте для checkout-модалки. Второй маппинг неизбежно
 * разошёлся бы с первым (цена, bundle-скидка, kind, delivery_mode), поэтому
 * источник один: и API, и RSC-страницы зовут эту функцию.
 */
export function toCatalogProductDto(product: MarketplaceCatalogItem): CatalogProductDto {
  const standardTier = product.tiers.find((tier) => tier.tier === 'standard') ?? null;
  const savings =
    product.kind === 'bundle'
      ? bundleSavings(product.bundleItems ?? [], standardTier?.priceUsd ?? 0)
      : null;

  return {
    id: product.id,
    slug: product.slug,
    // false — карточка «скоро» или сломанный seed без runtime-роли.
    installable: Boolean(
      product.agentId || product.agentSlug || product.kind === 'bundle',
    ),
    category: product.category,
    featured: product.featured,
    // Булево, а не `undefined`: витрина не должна угадывать бета-статус.
    isBeta: product.isBeta === true,
    /*
     * Заглушка — свойство СЛАГА, а не строки БД: у анонсов нет runtime-роли,
     * поэтому `agentSlug` в проде пуст (join по `agents` ничего не находит).
     * Список `STUB_AGENT_SLUGS` — единственный источник правды, и он же закрывает
     * заказ на сервере.
     */
    isStub: isStubAgent(product.slug),
    // Разовая покупка (AEO-аудитор): сервер не требует Agent OS, UI не рисует
    // OS-гейт. Поле считается из списка слагов, а не из колонки БД, — миграция
    // не нужна, и старый ответ API просто не присылает поле.
    isOneTime: isOneTimeProduct(product.slug),
    icon: product.icon,
    coverUrl: product.coverUrl,
    copy: product.copy,
    version: product.version,
    createdAt: product.createdAt,
    kind: product.kind,
    deliveryMode: product.deliveryMode,
    sortOrder: product.sortOrder,
    bundle:
      product.kind === 'bundle' && savings
        ? {
            items: (product.bundleItems ?? []).map((item) => ({
              slug: item.slug,
              name: item.name,
              category: item.category,
              icon: item.icon,
              priceUsd: item.priceUsd,
              position: item.position,
            })),
            listTotalUsd: savings.listTotalUsd,
            saveUsd: savings.saveUsd,
            savePercent: savings.savePercent,
          }
        : null,
    tiers: product.tiers.map((tier) => ({
      tier: tier.tier,
      title: tier.title,
      priceUsd: tier.priceUsd,
      currency: tier.currency,
      termDays: tier.termDays,
      features: tier.features,
      limits: {
        runsPerMonth: tier.limits.runsPerMonth,
        safetyRunsPerDay: tier.limits.safetyRunsPerDay,
        maxPagesPerRun: tier.limits.maxPagesPerRun,
        maxOutputTokens: tier.limits.maxOutputTokens,
        artifacts: tier.limits.artifacts,
        modes: tier.limits.modes,
      },
    })),
  } as CatalogProductDto;
}
