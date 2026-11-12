/**
 * Синхронизация витрины: Supabase → `public/llms.txt` + `data/marketplace.ts`.
 *
 * Запуск: `npm run sync:catalog` (и автоматически перед `npm run build`
 * через `prebuild`).
 *
 * Правила синхронизации:
 *   1. Источник фактов — `public.marketplace_products` + `marketplace_tiers`
 *      (service_role, только на сервере/билде). Если БД недоступна на билде —
 *      берём локальный `data/catalog-snapshot.json`, если нет и его — файловый
 *      сид. Сборка не должна падать из-за сети.
 *   2. Из БД приходят: список live-агентов (новый агент появляется в витрине
 *      сам), цены/сроки/активность тарифов. Из файлового сида остаются:
 *      маркетинговый копирайт и политика запуска (`status`, `isBeta`,
 *      `featured`, порядок). Это осознанно: на проде часть миграций каталога
 *      (113/115/117) ещё не применена, и слепое «БД — правда» откатило бы
 *      беты, AEO-assisted и скрыло бы AI Financial Analyst. Когда БД догонит
 *      миграции, объединение даёт ровно строки БД.
 *   3. `llms.txt` генерируется целиком: каталог — из объединённого каталога,
 *      остальные разделы — статичный шаблон сайта.
 *   4. Скрипт идемпотентен: файл пишется только если содержимое изменилось,
 *      в выводе нет дат и случайных значений. Повторный запуск — без диффа.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';

import { MARKETPLACE_SEED } from '@/data/marketplace';
import { STUB_AGENT_SLUGS } from '@/lib/agents/types';
import { applyStage3Pricing } from '@/lib/marketplace/pricing';
import {
  parseFeatures,
  parseLimits,
  parsePrice,
  parseProductCopy,
  parseTermDays,
  parseTier,
} from '@/lib/marketplace/schema';
import type {
  MarketplaceCatalogItem,
  MarketplaceLimits,
  MarketplaceTierOffer,
  MarketplaceTier,
} from '@/lib/marketplace/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LLMS_PATH = join(ROOT, 'public', 'llms.txt');
const SEED_PATH = join(ROOT, 'data', 'marketplace.ts');
const SNAPSHOT_PATH = join(ROOT, 'data', 'catalog-snapshot.json');

/** Канонический адрес прода: env на CI подменён заглушкой, поэтому не читаем его. */
const SITE_URL = 'https://getmono.site';
const FETCH_TIMEOUT_MS = 15_000;
const SNAPSHOT_VERSION = 1;
const UNKNOWN_DATE = '1970-01-01T00:00:00.000Z';

/* ─────────────────────────────── окружение ───────────────────────────────── */

/**
 * Мини-загрузчик `.env.local`: Next читает его сам, а `tsx scripts/...` —
 * нет. Без этого `npm run prebuild` локально не увидел бы Supabase.
 */
function loadLocalEnv(): void {
  for (const file of ['.env.local', '.env']) {
    const path = join(ROOT, file);
    if (!existsSync(path)) continue;
    for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

/* ─────────────────────────── Supabase → каталог ──────────────────────────── */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isoOrUnknown(value: unknown): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : UNKNOWN_DATE;
}

function agentJoin(value: unknown): Record<string, unknown> {
  const first = Array.isArray(value) ? value[0] : value;
  return asRecord(first) ?? {};
}

function mapTierRow(row: Record<string, unknown>, productId: string): MarketplaceTierOffer | null {
  const tier = parseTier(row.tier);
  if (!tier) return null;

  return {
    id: typeof row.id === 'string' ? row.id : `${productId}:${tier}`,
    productId,
    tier,
    title:
      typeof row.title === 'string' && row.title.trim() ? row.title.trim().slice(0, 80) : tier,
    priceUsd: parsePrice(row.price_usd),
    currency: 'USD',
    termDays: parseTermDays(row.term_days),
    limits: parseLimits(row.limits),
    features: parseFeatures(row.features),
    isActive: row.is_active !== false,
    sortOrder:
      typeof row.sort_order === 'number' && Number.isFinite(row.sort_order) ? row.sort_order : 0,
  };
}

function mapProductRow(row: Record<string, unknown>): MarketplaceCatalogItem | null {
  const slug = typeof row.slug === 'string' ? row.slug.trim() : '';
  const id = typeof row.id === 'string' ? row.id : '';
  if (!slug || !id) return null;

  const agent = agentJoin(row.agents);
  const agentName = typeof agent.name === 'string' ? agent.name : slug;
  const agentDescription = typeof agent.description === 'string' ? agent.description : '';
  const status =
    row.status === 'live' || row.status === 'archived' ? row.status : 'draft';
  const kind =
    row.kind === 'bundle' || row.kind === 'service' || row.kind === 'subscription'
      ? row.kind
      : 'agent';

  const tiers = (Array.isArray(row.marketplace_tiers) ? row.marketplace_tiers : [])
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((item) => mapTierRow(item, id))
    .filter((item): item is MarketplaceTierOffer => item !== null)
    .sort((left, right) => left.sortOrder - right.sortOrder);

  return {
    id,
    slug,
    agentId: stringOrNull(row.agent_id),
    agentSlug: stringOrNull(agent.slug),
    kind,
    deliveryMode: row.delivery_mode === 'assisted' ? 'assisted' : 'self-serve',
    category:
      typeof row.category === 'string' && row.category.trim() ? row.category.trim() : 'other',
    status,
    featured: row.featured === true,
    isBeta: row.is_beta === true,
    sortOrder:
      typeof row.sort_order === 'number' && Number.isFinite(row.sort_order) ? row.sort_order : 0,
    icon: stringOrNull(row.icon),
    coverUrl: stringOrNull(row.cover_url),
    copy: parseProductCopy(row.copy, agentName, agentDescription),
    version:
      typeof row.version === 'string' && row.version.trim() ? row.version.trim() : '1.0.0',
    createdAt: isoOrUnknown(row.created_at),
    updatedAt: isoOrUnknown(row.updated_at),
    tiers,
  };
}

async function fetchFromSupabase(): Promise<MarketplaceCatalogItem[] | null> {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) {
    console.log('[sync-catalog] Supabase не настроен (env) — беру локальные данные');
    return null;
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // Билд не должен висеть на мёртвой сети: 15 секунд и уходим в fallback.
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    },
  });

  try {
    const { data, error } = await client
      .from('marketplace_products')
      .select('*, marketplace_tiers(*), agents:agent_id (slug, name, description)')
      .order('sort_order', { ascending: true });

    if (error) throw new Error(error.message);

    return (Array.isArray(data) ? data : [])
      .map((row) => asRecord(row))
      .filter((row): row is Record<string, unknown> => row !== null)
      .map((row) => mapProductRow(row))
      .filter((row): row is MarketplaceCatalogItem => row !== null);
  } catch (error) {
    console.warn(
      '[sync-catalog] Supabase недоступен — беру локальный snapshot:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/* ───────────────────────────── snapshot-фоллбэк ───────────────────────────── */

interface SnapshotFile {
  version: number;
  source: 'supabase';
  products: MarketplaceCatalogItem[];
}

function isCatalogItem(value: unknown): value is MarketplaceCatalogItem {
  const record = asRecord(value);
  if (!record) return false;
  if (typeof record.id !== 'string' || typeof record.slug !== 'string') return false;
  if (typeof record.status !== 'string' || !Array.isArray(record.tiers)) return false;
  const copy = asRecord(record.copy);
  return Boolean(asRecord(copy?.ru) && asRecord(copy?.en));
}

function readSnapshot(): MarketplaceCatalogItem[] | null {
  if (!existsSync(SNAPSHOT_PATH)) return null;
  try {
    const parsed = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as unknown;
    const record = asRecord(parsed);
    const products = record?.products;
    if (!Array.isArray(products)) return null;
    const items = products.filter(isCatalogItem);
    return items.length > 0 ? items : null;
  } catch (error) {
    console.warn(
      '[sync-catalog] snapshot не прочитан:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

function renderSnapshot(items: MarketplaceCatalogItem[]): string {
  const payload: SnapshotFile = { version: SNAPSHOT_VERSION, source: 'supabase', products: items };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/* ──────────────────────────────── объединение ────────────────────────────── */

function cloneProduct(product: MarketplaceCatalogItem): MarketplaceCatalogItem {
  return structuredClone(product);
}

function mergeTiers(
  seedTiers: readonly MarketplaceTierOffer[],
  dbTiers: readonly MarketplaceTierOffer[],
): MarketplaceTierOffer[] {
  const dbByTier = new Map<MarketplaceTier, MarketplaceTierOffer>(
    dbTiers.map((tier) => [tier.tier, tier]),
  );
  const merged = new Map<MarketplaceTier, MarketplaceTierOffer>();

  for (const seedTier of seedTiers) {
    const dbTier = dbByTier.get(seedTier.tier);
    const tier = structuredClone(seedTier);
    if (dbTier) {
      // Деньги и срок — из БД; лимиты/фичи — редакционный контракт витрины.
      tier.priceUsd = dbTier.priceUsd;
      tier.termDays = dbTier.termDays;
      tier.isActive = dbTier.isActive;
    }
    merged.set(seedTier.tier, tier);
  }

  for (const dbTier of dbTiers) {
    if (!merged.has(dbTier.tier)) merged.set(dbTier.tier, structuredClone(dbTier));
  }

  return Array.from(merged.values()).sort((left, right) => left.sortOrder - right.sortOrder);
}

/**
 * Файловый сид + данные БД.
 *
 * Для товаров, которые уже есть на полке, сохраняем редакционные поля сида
 * (копирайт, статус, беты, порядок) и подтягиваем из БД цены/сроки тарифов.
 * Новый live-агент из БД добавляется на полку сам — ручная вставка карточки
 * больше не нужна.
 */
export function mergeCatalog(
  seed: readonly MarketplaceCatalogItem[],
  fromDb: readonly MarketplaceCatalogItem[],
): MarketplaceCatalogItem[] {
  const dbBySlug = new Map(fromDb.map((product) => [product.slug, product]));
  const onShelf = new Set(seed.map((product) => product.slug));

  const merged: MarketplaceCatalogItem[] = seed.map((product) => {
    const fromDatabase = dbBySlug.get(product.slug);
    if (!fromDatabase) return cloneProduct(product);
    return {
      ...cloneProduct(product),
      tiers: mergeTiers(product.tiers, fromDatabase.tiers),
    };
  });

  for (const product of fromDb) {
    if (onShelf.has(product.slug)) continue;
    if (product.status !== 'live' || product.kind !== 'agent') continue;
    onShelf.add(product.slug);
    merged.push(cloneProduct(product));
  }

  return merged.sort(
    (left, right) => left.sortOrder - right.sortOrder || left.slug.localeCompare(right.slug),
  );
}

/* ────────────────────────────── рендер llms.txt ──────────────────────────── */

function isStubSlug(slug: string): boolean {
  return (STUB_AGENT_SLUGS as readonly string[]).includes(slug);
}

function money(value: number): string {
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(2);
}

function sentence(value: string): string {
  const trimmed = value.trim().replace(/[.]+$/, '');
  return trimmed ? `${trimmed}.` : '';
}

/**
 * Строка каталога начинается со строчной буквы, как в существующем llms.txt:
 * «- [AEO-аудитор](…): проверяет…». Аббревиатуры и имена собственные не трогаем.
 */
function bulletLead(value: string): string {
  const text = sentence(value);
  return /^[A-ZА-ЯЁ][a-zа-яё]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

function standardPrice(product: MarketplaceCatalogItem): number | null {
  const standard = product.tiers.find((tier) => tier.tier === 'standard' && tier.isActive);
  if (standard && standard.priceUsd > 0) return standard.priceUsd;
  const cheapest = product.tiers
    .filter((tier) => tier.isActive && tier.priceUsd > 0)
    .map((tier) => tier.priceUsd);
  return cheapest.length > 0 ? Math.min(...cheapest) : null;
}

function priceLine(product: MarketplaceCatalogItem): string {
  const price = standardPrice(product);
  if (isStubSlug(product.slug)) return 'Карточка в разработке: продажи пока нет.';
  if (price === null) return '';
  if (product.deliveryMode === 'assisted') {
    return `Разовый отчёт — $${money(price)} (Standard).`;
  }
  const standard = product.tiers.find((tier) => tier.tier === 'standard' && tier.isActive);
  if (standard?.termDays === 30) return `Standard — $${money(price)} в месяц.`;
  return `Standard — $${money(price)}.`;
}

export function renderLlms(catalog: readonly MarketplaceCatalogItem[]): string {
  const agents = catalog
    .filter((product) => product.status === 'live' && product.kind === 'agent')
    .sort((left, right) => left.sortOrder - right.sortOrder || left.slug.localeCompare(right.slug));

  const sellablePrices = agents
    .filter((product) => !isStubSlug(product.slug))
    .map((product) => standardPrice(product))
    .filter((price): price is number => price !== null);

  const fromPrice = sellablePrices.length > 0 ? Math.min(...sellablePrices) : null;

  const catalogBullet =
    `- [Каталог AI-агентов](${SITE_URL}/agents/): витрина готовых агентов — описание, ` +
    'цены, оплата и выдача доступа.' +
    (fromPrice !== null ? ` Standard — от $${money(fromPrice)}.` : '') +
    ' Тарифы Mindful и Super Smart — по запросу.';

  const productBullets = agents.map((product) => {
    const summary = bulletLead(product.copy.ru.summary);
    const price = priceLine(product);
    return `- [${product.copy.ru.name}](${SITE_URL}/agents/${product.slug}/): ${[summary, price]
      .filter(Boolean)
      .join(' ')}`;
  });

  return [
    '# mono.',
    '',
    `> mono. — студия AI-решений из Тбилиси: AI-агенты, AI-консьерж и сайты под ключ. Готовые AI-агенты с ценами и оплатой продаются в каталоге: ${SITE_URL}/agents/`,
    '',
    'Проектируем и внедряем AI-агентов, автоматизируем бизнес-процессы и делаем сайты, где результат считается в метриках. Работаем с малым, средним и крупным бизнесом: от готового сайта с консьержем до мульти-агентных систем с HITL и SLA. Основной язык сайта — русский, есть английская версия.',
    '',
    '## Каталог AI-агентов',
    '',
    catalogBullet,
    ...productBullets,
    '',
    '## Страницы',
    '',
    `- [AI-консьерж](${SITE_URL}/concierge/): продукт студии — отвечает 24/7 по базе знаний, собирает заявки в Telegram, понимает голосовой ввод.`,
    `- [AI-агенты](${SITE_URL}/ai-agents/): разработка агентов под конкретный процесс — RAG, tools и API, оценка качества ответов, эскалации.`,
    `- [AI Search (AEO)](${SITE_URL}/ai-search/): бесплатная AEO-оценка сайта 0–100 за 10 секунд по 24 проверкам. Дальше — разовый отчёт AEO-аудитора за $49, без подписки.`,
    `- [Agent OS](${SITE_URL}/agent-os/): платформа автоматизации для среднего бизнеса — кастомные агенты Sales и Support, интеграция с CRM (Bitrix24, Altegio), панель управления. Пилот — от $5,000.`,
    `- [Enterprise OS](${SITE_URL}/enterprise-os/): мульти-агентные сети, HITL и безопасность, выделенный SLA.`,
    `- [Цены и уровни](${SITE_URL}/pricing/): SMB «Клиентский поток» — $1,000 setup + $300/мес, Agent OS — от $5,000, Enterprise AI — от $100,000.`,
    `- [Кейсы](${SITE_URL}/cases/): демо-сценарии и продуктовые примеры.`,
    `- [О студии](${SITE_URL}/about/): команда, подход и компетенции.`,
    `- [Контакты](${SITE_URL}/contact/): способы связи и заявка на разбор задачи.`,
    `- [English version](${SITE_URL}/en/): the studio site in English.`,
    '',
    '## Контакты',
    '',
    '- [Telegram](https://t.me/mono_supporty) — @mono_supporty, основной канал связи',
    '- [WhatsApp](https://wa.me/995501442150) — +995 501 442 150',
    '- [Email](mailto:hello@getmono.site) — общая почта студии',
    '- [Partners](mailto:partner@getmono.site) — партнёрская программа: условия и выплаты',
    '- Телефон: +995 501 442 150',
    '- Локация: Тбилиси, Грузия',
    `- Сайт: ${SITE_URL}`,
    '',
    '## Optional',
    '',
    `- [Блог](${SITE_URL}/blog/): статьи студии о AI-агентах, AEO и запусках.`,
    `- [Партнёрам](${SITE_URL}/partners/): партнёрская программа и условия вознаграждения.`,
    `- [Политика конфиденциальности](${SITE_URL}/privacy/): обработка персональных данных.`,
    `- [Пользовательское соглашение](${SITE_URL}/terms/): условия использования сайта.`,
    `- [Sitemap](${SITE_URL}/sitemap.xml): полный список индексируемых страниц.`,
    '',
  ].join('\n');
}

/* ────────────────────────── рендер data/marketplace.ts ───────────────────── */

const SEED_HEADER = `/**
 * ВНИМАНИЕ: файл сгенерирован \`scripts/sync-catalog.ts\`.
 *
 * Запуск: \`npm run sync:catalog\` (и автоматически в \`prebuild\` перед сборкой).
 * Ручные правки будут перезаписаны при следующей сборке. Менять каталог нужно
 * в Supabase (миграции) — скрипт подтянет цены, сроки и новые live-агенты.
 *
 * Источник: \`public.marketplace_products\` + \`marketplace_tiers\`, при
 * недоступной БД — \`data/catalog-snapshot.json\`, затем файловый сид.
 *
 * Редакционные поля (копирайт, статус, беты, порядок, лимиты) сохраняются из
 * предыдущей версии этого файла: витрина в репозитории опережает прод-БД
 * (миграции 113/115/117 ещё не применены), и синк не должен откатывать
 * запуск. Файл используется только как fallback, когда Supabase недоступен.
 */`;

function quote(value: string): string {
  return `'${value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n')}'`;
}

function renderArray(values: readonly string[]): string {
  return `[${values.map((value) => quote(value)).join(', ')}]`;
}

const LIMIT_KEYS: ReadonlyArray<keyof MarketplaceLimits> = [
  'runsPerMonth',
  'creditsPerMonth',
  'maxCreditsPerRun',
  'maxToolCallsPerRun',
  'safetyRunsPerDay',
  'maxPagesPerRun',
  'artifacts',
  'modes',
  'maxOutputTokens',
];

function renderLimits(limits: MarketplaceLimits, indent: string): string[] {
  const lines: string[] = [`${indent}limits: {`];
  for (const key of LIMIT_KEYS) {
    const value = limits[key];
    if (value === undefined) continue;
    const rendered =
      value === null
        ? 'null'
        : Array.isArray(value)
          ? renderArray(value)
          : String(value);
    lines.push(`${indent}  ${key}: ${rendered},`);
  }
  lines.push(`${indent}},`);
  return lines;
}

function renderTier(tier: MarketplaceTierOffer): string[] {
  return [
    '      {',
    `        id: ${quote(tier.id)},`,
    `        productId: ${quote(tier.productId)},`,
    `        tier: ${quote(tier.tier)},`,
    `        title: ${quote(tier.title)},`,
    `        priceUsd: ${String(tier.priceUsd)},`,
    `        currency: 'USD',`,
    `        termDays: ${tier.termDays === null ? 'null' : String(tier.termDays)},`,
    ...renderLimits(tier.limits, '        '),
    `        features: ${renderArray(tier.features)},`,
    `        isActive: ${String(tier.isActive)},`,
    `        sortOrder: ${String(tier.sortOrder)},`,
    '      },',
  ];
}

function renderCopyBlock(lang: 'ru' | 'en', product: MarketplaceCatalogItem): string[] {
  const block = product.copy[lang];
  return [
    `      ${lang}: {`,
    `        name: ${quote(block.name)},`,
    `        summary: ${quote(block.summary)},`,
    `        description: ${quote(block.description)},`,
    `        features: ${renderArray(block.features)},`,
    '      },',
  ];
}

function renderProduct(product: MarketplaceCatalogItem): string[] {
  const lines: string[] = [
    '  {',
    `    id: ${quote(product.id)},`,
    `    slug: ${quote(product.slug)},`,
    `    isBeta: ${String(product.isBeta)},`,
    `    agentId: ${product.agentId === null ? 'null' : quote(product.agentId)},`,
    `    agentSlug: ${product.agentSlug === null ? 'null' : quote(product.agentSlug)},`,
    `    kind: ${quote(product.kind)},`,
    `    deliveryMode: ${quote(product.deliveryMode)},`,
    `    category: ${quote(product.category)},`,
    `    status: ${quote(product.status)},`,
    `    featured: ${String(product.featured)},`,
    `    sortOrder: ${String(product.sortOrder)},`,
    `    icon: ${product.icon === null ? 'null' : quote(product.icon)},`,
    `    coverUrl: ${product.coverUrl === null ? 'null' : quote(product.coverUrl)},`,
    `    version: ${quote(product.version)},`,
    `    createdAt: ${quote(product.createdAt)},`,
    `    updatedAt: ${quote(product.updatedAt)},`,
    '    copy: {',
    ...renderCopyBlock('ru', product),
    ...renderCopyBlock('en', product),
    '    },',
    '    tiers: [',
  ];

  for (const tier of product.tiers) lines.push(...renderTier(tier));

  lines.push('    ],', '  },');
  return lines;
}

export function renderMarketplace(catalog: readonly MarketplaceCatalogItem[]): string {
  const lines: string[] = [
    SEED_HEADER,
    '',
    "import { applyStage3Pricing } from '@/lib/marketplace/pricing';",
    "import type { MarketplaceCatalogItem } from '@/lib/marketplace/types';",
    '',
    'const MARKETPLACE_SEED_RAW: MarketplaceCatalogItem[] = [',
  ];

  for (const product of catalog) lines.push(...renderProduct(product));

  lines.push(
    '];',
    '',
    '/**',
    ' * Витрина с ценами этапа 3: Mindful = Standard × 3.5, Super Smart — Custom (0).',
    ' * Правило применяется один раз здесь, как и раньше; повторный прогон синка',
    ' * его не дублирует.',
    ' */',
    'export const MARKETPLACE_SEED: MarketplaceCatalogItem[] = MARKETPLACE_SEED_RAW.map(',
    '  (product) => ({',
    '    ...product,',
    '    tiers: applyStage3Pricing(product.tiers),',
    '  }),',
    ');',
    '',
  );

  return lines.join('\n');
}

/* ──────────────────────────────── запись ─────────────────────────────────── */

function writeIfChanged(path: string, next: string): boolean {
  const previous = existsSync(path) ? readFileSync(path, 'utf8') : '';
  if (previous === next) {
    console.log(`[sync-catalog] ${path.slice(ROOT.length + 1)} — без изменений`);
    return false;
  }
  writeFileSync(path, next, 'utf8');
  console.log(`[sync-catalog] ${path.slice(ROOT.length + 1)} — обновлён`);
  return true;
}

/* ───────────────────────────────── main ──────────────────────────────────── */

async function main(): Promise<void> {
  loadLocalEnv();

  const fromSupabase = await fetchFromSupabase();
  const snapshot = fromSupabase ? null : readSnapshot();
  const dbItems = fromSupabase ?? snapshot ?? MARKETPLACE_SEED.map(cloneProduct);
  const source = fromSupabase ? 'Supabase' : snapshot ? 'snapshot' : 'файловый сид';

  const catalog = mergeCatalog(MARKETPLACE_SEED, dbItems);
  const live = catalog.filter((product) => product.status === 'live' && product.kind === 'agent');
  if (live.length === 0) {
    throw new Error('в каталоге нет live-агентов — отказываюсь перезаписывать llms.txt');
  }

  const llms = renderLlms(catalog);
  const marketplace = renderMarketplace(catalog);

  console.log(
    `[sync-catalog] источник: ${source}; строк в БД: ${dbItems.length}; live-агентов: ${live.length}`,
  );

  writeIfChanged(LLMS_PATH, llms);
  writeIfChanged(SEED_PATH, marketplace);
  if (fromSupabase) writeIfChanged(SNAPSHOT_PATH, renderSnapshot(fromSupabase));
}

const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main().catch((error: unknown) => {
    console.error(
      '[sync-catalog] ошибка:',
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  });
}
