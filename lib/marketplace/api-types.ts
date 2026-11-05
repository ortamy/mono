import type { MarketplaceLimits, MarketplaceTier } from './types';

/**
 * Контракты Marketplace API для клиента.
 *
 * Изоморфный модуль: его импортируют и route handlers, и React-компоненты, и
 * тесты. Никаких `node:fs`, Supabase и React — иначе витрина потащила бы
 * серверные зависимости в бандл.
 *
 * Зачем отдельные DTO, а не `MarketplaceCatalogItem`: API намеренно отдаёт
 * ПОДМНОЖЕСТВО полей. Внутренние `agentId`, `status`, `sortOrder` и промпты
 * роли клиенту не нужны, а публичная форма должна быть зафиксирована типом —
 * тогда случайное поле не утечёт в JSON незаметно.
 */

/** Тариф в публичном каталоге. Цены — часть оффера, поэтому они здесь есть. */
export interface CatalogTierDto {
  tier: MarketplaceTier;
  title: string;
  priceUsd: number;
  currency: 'USD';
  /** null — бессрочно. */
  termDays: number | null;
  features: string[];
  limits: CatalogTierLimitsDto;
}

/**
 * Лимиты тарифа для витрины.
 *
 * `null` — явный безлимит, `0` — «нельзя». Витрина печатает это словами, а не
 * числом: «Безлимит» вместо «null» и «Не входит» вместо «0».
 */
export interface CatalogTierLimitsDto {
  runsPerMonth: number | null;
  artifacts: string[];
  modes: string[];
  safetyRunsPerDay?: number | null;
  maxPagesPerRun?: number | null;
  maxOutputTokens?: number | null;
}

export interface CatalogProductCopyDto {
  name: string;
  summary: string;
  description: string;
  features: string[];
}

export interface CatalogProductDto {
  id: string;
  slug: string;
  category: string;
  featured: boolean;
  icon: string | null;
  coverUrl: string | null;
  copy: Record<'ru' | 'en', CatalogProductCopyDto>;
  version: string;
  /** Дата публикации: по ней витрина ставит бейдж NEW (30 дней). */
  createdAt: string;
  tiers: CatalogTierDto[];
}

export interface CatalogResponse {
  ok: boolean;
  products?: CatalogProductDto[];
  error?: string;
}

/** Расход квоты за текущий период. Считается по `agent_runs`, если база жива. */
export interface MarketplaceUsageDto {
  usedRuns: number;
  limitRuns: number | null;
  periodStart: string;
}

export interface EntitlementTierDto {
  tier: MarketplaceTier;
  title: string;
  termDays: number | null;
  features: string[];
  limits: MarketplaceLimits;
}

export interface EntitlementDto {
  product: {
    id: string;
    slug: string;
    category: string;
    icon: string | null;
    copy: Record<'ru' | 'en', CatalogProductCopyDto>;
    version: string;
    status: string;
  };
  tier: EntitlementTierDto;
  status: string;
  source: string;
  startedAt: string;
  expiresAt: string | null;
  usable: boolean;
  capabilities: string[];
  /**
   * Расхода может не быть: без Supabase счётчик не читается. Тогда витрина
   * показывает лимит без прогресса — это честнее нуля.
   */
  usage?: MarketplaceUsageDto | null;
}

export interface EntitlementsResponse {
  ok: boolean;
  agents?: EntitlementDto[];
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Кабинет: запуск агента и пакет артефактов                                  */
/* -------------------------------------------------------------------------- */

/** Файл пакета, который клиент видит во вкладке «Пакет». */
export interface AgentArtifactDto {
  id: string;
  kind: 'jsonld' | 'llms_txt' | 'capability_manifest';
  path: string;
  version: number;
  status: 'draft' | 'approved' | 'published' | 'rejected';
  bytes: number;
  sha256: string;
  artifactKey: string;
  createdAt: string;
  /** Содержимое отдаётся владельцу: файл маленький, отдельный download-роут лишний. */
  content: string;
}

export interface AgentArtifactsResponse {
  ok: boolean;
  artifacts?: AgentArtifactDto[];
  error?: string;
}

/**
 * Ответ кабинетного запуска.
 *
 * `artifactsDropped` — файлы, которые тариф не разрешил: UI показывает
 * заблокированные карточки с апгрейдом, а не молчит. `usage` приходит уже
 * посчитанным, чтобы прогресс-бар обновился без второго запроса.
 */
export interface AgentRunResponse {
  ok: boolean;
  run?: {
    id: string;
    createdAt: string;
    status: string;
    outputText: string;
  };
  tier?: MarketplaceTier;
  artifacts?: Array<{ id: string; kind: string; path: string; version: number }>;
  artifactsDropped?: Array<{ kind: string; path: string; reason: string }>;
  artifactError?: string | null;
  usage?: MarketplaceUsageDto;
  error?: string;
  /** `no-entitlement` | `mode-not-allowed` | `quota-exceeded` | `no-domain`… */
  code?: string;
}

export interface MarketplaceOrderDto {
  id: string;
  status: string;
  tier: MarketplaceTier;
  amountUsd: number;
  termDays: number | null;
  createdAt: string;
}

export interface OrderResponse {
  ok: boolean;
  reused?: boolean;
  order?: MarketplaceOrderDto;
  error?: string;
}
