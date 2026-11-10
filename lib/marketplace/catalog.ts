import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { MARKETPLACE_SEED } from '@/data/marketplace';

import { parseFeatures, parseLimits, parsePrice, parseProductCopy, parseTermDays, parseTier } from './schema';
import type {
  MarketplaceBundleItem,
  MarketplaceCatalogItem,
  MarketplaceDeliveryMode,
  MarketplaceTierOffer,
} from './types';

/**
 * Чтение каталога.
 *
 * Правда — Supabase. Если база не настроена или таблицы 079 ещё нет, отдаём
 * файловый сид: витрина должна открываться в локальной разработке, а не падать
 * 500. Для денег такого fallback нет — orders/entitlements закрываются
 * fail-closed (см. orders.ts).
 */

const MISSING_TABLE = /does not exist|schema cache|Could not find the table/i;

export interface CatalogQuery {
  /** Для админки: показать draft/archived. */
  includeDraft?: boolean;
  /** Для админки: показать снятые с продажи тарифы. */
  includeInactive?: boolean;
}

interface AgentJoin {
  slug?: unknown;
  name?: unknown;
  description?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function agentJoin(value: unknown): AgentJoin {
  if (Array.isArray(value)) return (asRecord(value[0]) as AgentJoin) ?? {};
  return (asRecord(value) as AgentJoin) ?? {};
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isoOrNow(value: unknown): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? value
    : new Date().toISOString();
}

/** `self-serve` — безопасный дефолт обратной совместимости (как в 103). */
function parseDeliveryMode(value: unknown): MarketplaceDeliveryMode {
  return value === 'assisted' ? 'assisted' : 'self-serve';
}

function mapTierRow(row: Record<string, unknown>): MarketplaceTierOffer | null {
  const tier = parseTier(row.tier);
  const productId = typeof row.product_id === 'string' ? row.product_id : '';
  if (!tier || !productId) return null;

  return {
    id: typeof row.id === 'string' ? row.id : productId,
    productId,
    tier,
    title: typeof row.title === 'string' && row.title.trim() ? row.title.trim().slice(0, 80) : tier,
    priceUsd: parsePrice(row.price_usd),
    currency: 'USD',
    termDays: parseTermDays(row.term_days),
    limits: parseLimits(row.limits),
    features: parseFeatures(row.features),
    isActive: row.is_active !== false,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
  };
}

function mapProductRow(
  row: Record<string, unknown>,
  tiers: unknown,
  bundleItems: MarketplaceBundleItem[],
): MarketplaceCatalogItem | null {
  const slug = typeof row.slug === 'string' ? row.slug.trim() : '';
  const id = typeof row.id === 'string' ? row.id : '';
  if (!slug || !id) return null;

  const agent = agentJoin(row.agents);
  const agentName = typeof agent.name === 'string' ? agent.name : slug;
  const agentDescription = typeof agent.description === 'string' ? agent.description : '';

  const status = row.status === 'live' || row.status === 'archived' ? row.status : 'draft';
  const kind =
    row.kind === 'bundle' || row.kind === 'service' || row.kind === 'subscription'
      ? row.kind
      : 'agent';

  const mappedTiers = (Array.isArray(tiers) ? tiers : [])
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null)
    .map(mapTierRow)
    .filter((item): item is MarketplaceTierOffer => item !== null)
    .sort((left, right) => left.sortOrder - right.sortOrder);

  return {
    id,
    slug,
    agentId: stringOrNull(row.agent_id),
    // Slug — только из реальной связи agents. Подставлять сюда slug товара
    // нельзя: карточка без runtime-роли стала бы «исполнимой» на бумаге.
    agentSlug: stringOrNull(agent.slug),
    kind,
    deliveryMode: parseDeliveryMode(row.delivery_mode),
    category: typeof row.category === 'string' && row.category.trim() ? row.category.trim() : 'other',
    status,
    featured: row.featured === true,
    // Колонка 115. Старая БД без неё отдаёт undefined — это «не бета», а не
    // ошибка: каталог обязан открываться до применения миграции.
    isBeta: row.is_beta === true,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    icon: stringOrNull(row.icon),
    coverUrl: stringOrNull(row.cover_url),
    copy: parseProductCopy(row.copy, agentName, agentDescription),
    version: typeof row.version === 'string' && row.version.trim() ? row.version.trim() : '1.0.0',
    createdAt: isoOrNow(row.created_at),
    updatedAt: isoOrNow(row.updated_at),
    tiers: mappedTiers,
    bundleItems,
  };
}

/**
 * Строки `marketplace_bundle_items` → состав по id связки.
 *
 * Standard-цена компонента нужна витрине для «суммы по отдельности»; берём
 * только активный тариф, иначе экономия посчиталась бы по снятой цене.
 */
function mapBundleRows(rows: unknown): Map<string, MarketplaceBundleItem[]> {
  const byBundle = new Map<string, MarketplaceBundleItem[]>();
  if (!Array.isArray(rows)) return byBundle;

  for (const raw of rows) {
    const row = asRecord(raw);
    if (!row) continue;

    const bundleId = typeof row.bundle_product_id === 'string' ? row.bundle_product_id : '';
    const component = asRecord(row.component);
    if (!bundleId || !component) continue;

    const productId = typeof component.id === 'string' ? component.id : '';
    const slug = typeof component.slug === 'string' ? component.slug.trim() : '';
    if (!productId || !slug) continue;

    const kind =
      component.kind === 'bundle' || component.kind === 'service' ? component.kind : 'agent';
    const status =
      component.status === 'live' || component.status === 'archived' ? component.status : 'draft';
    const copy = parseProductCopy(component.copy, slug, '');

    let priceUsd = 0;
    const tiers = Array.isArray(component.marketplace_tiers) ? component.marketplace_tiers : [];
    for (const tierRaw of tiers) {
      const tier = asRecord(tierRaw);
      if (!tier || tier.tier !== 'standard' || tier.is_active === false) continue;
      priceUsd = parsePrice(tier.price_usd);
      break;
    }

    const item: MarketplaceBundleItem = {
      productId,
      slug,
      kind,
      status,
      category: typeof component.category === 'string' ? component.category.trim() : 'other',
      icon: stringOrNull(component.icon),
      name: { ru: copy.ru.name, en: copy.en.name },
      priceUsd,
      position: typeof row.position === 'number' ? row.position : 0,
    };

    const list = byBundle.get(bundleId);
    if (list) list.push(item);
    else byBundle.set(bundleId, [item]);
  }

  for (const list of Array.from(byBundle.values())) {
    list.sort((left, right) => left.position - right.position);
  }
  return byBundle;
}

function filterCatalog(items: MarketplaceCatalogItem[], query: CatalogQuery): MarketplaceCatalogItem[] {
  const includeDraft = query.includeDraft === true;
  const includeInactive = query.includeInactive === true;

  return items
    .filter((item) => includeDraft || item.status === 'live')
    .map((item) => ({
      ...item,
      tiers: includeInactive ? item.tiers : item.tiers.filter((tier) => tier.isActive),
    }))
    .filter((item) => includeDraft || item.tiers.length > 0)
    .sort((left, right) => left.sortOrder - right.sortOrder || left.slug.localeCompare(right.slug));
}

/** Копия сида: вызывающий код не должен мутировать модульную константу. */
function seedCatalog(): MarketplaceCatalogItem[] {
  return MARKETPLACE_SEED.map((item) => ({
    ...item,
    copy: { ru: { ...item.copy.ru }, en: { ...item.copy.en } },
    tiers: item.tiers.map((tier) => ({ ...tier, limits: { ...tier.limits } })),
    bundleItems: (item.bundleItems ?? []).map((component) => ({
      ...component,
      name: { ...component.name },
    })),
  }));
}

export async function listCatalog(query: CatalogQuery = {}): Promise<MarketplaceCatalogItem[]> {
  if (!(await isSupabaseReady())) return filterCatalog(seedCatalog(), query);

  const client = serviceClient();
  if (!client) return filterCatalog(seedCatalog(), query);

  const { data, error } = await client
    .from('marketplace_products')
    .select('*, marketplace_tiers(*), agents:agent_id (slug, name, description)')
    .order('sort_order', { ascending: true })
    .order('slug', { ascending: true });

  if (error) {
    if (MISSING_TABLE.test(error.message)) {
      console.warn('[marketplace/catalog] tables 079 missing — using file seed');
      return filterCatalog(seedCatalog(), query);
    }
    throw new Error(`marketplace catalog read failed: ${error.message}`);
  }

  const rows = (Array.isArray(data) ? data : [])
    .map((row) => asRecord(row))
    .filter((row): row is Record<string, unknown> => row !== null);

  /*
   * Состав связок читаем отдельным запросом, а не `!inner`-join: join по
   * nullable-связи потерял бы агентов и сервисы из каталога. Если миграция 103
   * не применена — связки остаются без состава, то есть непродаваемыми, но
   * каталог продолжает работать.
   */
  const bundleIds = rows
    .filter((row) => row.kind === 'bundle' && typeof row.id === 'string')
    .map((row) => row.id as string);

  let bundleMap = new Map<string, MarketplaceBundleItem[]>();
  if (bundleIds.length > 0) {
    const { data: bundleRows, error: bundleError } = await client
      .from('marketplace_bundle_items')
      .select(
        'bundle_product_id, position, component:component_product_id (id, slug, kind, status, category, icon, copy, marketplace_tiers (tier, price_usd, is_active))',
      )
      .in('bundle_product_id', bundleIds);

    if (bundleError) {
      if (!MISSING_TABLE.test(bundleError.message)) {
        console.warn('[marketplace/catalog] bundle items read failed:', bundleError.message);
      }
    } else {
      bundleMap = mapBundleRows(bundleRows);
    }
  }

  const items = rows
    .map((row) => {
      const id = typeof row.id === 'string' ? row.id : '';
      const bundleItems = bundleMap.get(id) ?? [];
      return mapProductRow(row, row.marketplace_tiers, bundleItems);
    })
    .filter((item): item is MarketplaceCatalogItem => item !== null);

  return filterCatalog(items, query);
}

export async function getCatalogItemBySlug(
  slug: string,
  query: CatalogQuery = {},
): Promise<MarketplaceCatalogItem | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;
  const items = await listCatalog(query);
  return items.find((item) => item.slug === normalized) ?? null;
}

export async function getCatalogItemById(
  id: string,
  query: CatalogQuery = {},
): Promise<MarketplaceCatalogItem | null> {
  if (!id) return null;
  const items = await listCatalog(query);
  return items.find((item) => item.id === id) ?? null;
}

export async function getTierOffer(
  productId: string,
  tier: string,
  query: CatalogQuery = { includeDraft: true, includeInactive: true },
): Promise<MarketplaceTierOffer | null> {
  const product = await getCatalogItemById(productId, query);
  if (!product) return null;
  return product.tiers.find((item) => item.tier === tier) ?? null;
}
