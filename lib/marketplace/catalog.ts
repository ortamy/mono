import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { MARKETPLACE_SEED } from '@/data/marketplace';

import { parseFeatures, parseLimits, parsePrice, parseProductCopy, parseTermDays, parseTier } from './schema';
import type { MarketplaceCatalogItem, MarketplaceTierOffer } from './types';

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
): MarketplaceCatalogItem | null {
  const slug = typeof row.slug === 'string' ? row.slug.trim() : '';
  const id = typeof row.id === 'string' ? row.id : '';
  if (!slug || !id) return null;

  const agent = agentJoin(row.agents);
  const agentName = typeof agent.name === 'string' ? agent.name : slug;
  const agentDescription = typeof agent.description === 'string' ? agent.description : '';

  const status = row.status === 'live' || row.status === 'archived' ? row.status : 'draft';
  const kind = row.kind === 'bundle' || row.kind === 'service' ? row.kind : 'agent';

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
    category: typeof row.category === 'string' && row.category.trim() ? row.category.trim() : 'other',
    status,
    featured: row.featured === true,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    icon: stringOrNull(row.icon),
    coverUrl: stringOrNull(row.cover_url),
    copy: parseProductCopy(row.copy, agentName, agentDescription),
    version: typeof row.version === 'string' && row.version.trim() ? row.version.trim() : '1.0.0',
    createdAt: isoOrNow(row.created_at),
    updatedAt: isoOrNow(row.updated_at),
    tiers: mappedTiers,
  };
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

  const items = (Array.isArray(data) ? data : [])
    .map((row) => {
      const record = asRecord(row);
      if (!record) return null;
      return mapProductRow(record, record.marketplace_tiers);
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


