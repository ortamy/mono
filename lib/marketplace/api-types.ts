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

/** Компонент связки в витрине. `name` — оба языка: язык выбирает клиент. */
export interface CatalogBundleItemDto {
  slug: string;
  name: Record<'ru' | 'en', string>;
  category: string;
  icon: string | null;
  /** Standard-цена компонента: справочная, не цена к оплате. */
  priceUsd: number;
  position: number;
}

/**
 * Блок связки для карточки и модалки.
 *
 * `listTotalUsd`/`saveUsd`/`savePercent` считает сервер: клиент не умножает
 * деньги. Объект приходит только когда экономия положительная.
 */
export interface CatalogBundleDto {
  items: CatalogBundleItemDto[];
  listTotalUsd: number;
  saveUsd: number;
  savePercent: number;
}

export interface CatalogProductDto {
  id: string;
  slug: string;
  /** false — карточка «скоро» или сломанный seed без runtime-роли. */
  installable?: boolean;
  category: string;
  featured: boolean;
  /**
   * Ранний доступ (миграция 115). Опционально ради старых клиентов и файлового
   * сида: отсутствие поля означает «не бета», а не «сломанный каталог».
   */
  isBeta?: boolean;
  /**
   * Агент-заглушка: карточка опубликована как анонс, но продавать нельзя
   * (`STUB_AGENT_SLUGS`, миграция 118). Витрина показывает бейдж «В
   * разработке» и выключенную кнопку; сервер отвечает 409 на заказ.
   * Опционально: отсутствие поля — не заглушка.
   */
  isStub?: boolean;
  /**
   * Разовая покупка без Agent OS (`lib/marketplace/purchase-mode.ts`):
   * AEO-аудитор продаётся отчётом за прогон, а не подпиской. UI не показывает
   * OS-гейт, сервер не требует `canBuyAgents`. Опционально: отсутствие поля —
   * обычный агент с требованием ОС.
   */
  isOneTime?: boolean;
  icon: string | null;
  coverUrl: string | null;
  copy: Record<'ru' | 'en', CatalogProductCopyDto>;
  version: string;
  /** Дата публикации: по ней витрина ставит бейдж NEW (30 дней). */
  createdAt: string;
  tiers: CatalogTierDto[];
  /**
   * Поля миграции 103 — опциональные: файловый сид и старые клиенты их не
   * знают. Обязательными они станут, когда витрина научится их показывать.
   */
  kind?: 'agent' | 'bundle' | 'service' | 'subscription';
  deliveryMode?: 'self-serve' | 'assisted';
  sortOrder?: number;
  bundle?: CatalogBundleDto | null;
}

export interface CatalogResponse {
  ok: boolean;
  products?: CatalogProductDto[];
  /**
   * Какие способы оплаты реально включены на сервере. Витрина не должна
   * показывать «крипту», если не задан ключ BlockBee: обещать оплату, которой
   * нет, хуже, чем не показывать метод.
   */
  methods?: CheckoutMethodsDto;
  error?: string;
}

export interface CheckoutMethodsDto {
  crypto: boolean;
  bank: boolean;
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
    /*
     * Как товар доводится до клиента. `assisted` — запуска из кабинета нет:
     * клиент оставляет бриф, прогон делает студия. Опционально ради старых
     * ответов API: отсутствие поля означает self-serve.
     */
    deliveryMode?: 'self-serve' | 'assisted';
    /** `bundle` — упаковка; собственного runtime у строки нет. */
    kind?: 'agent' | 'bundle' | 'service' | 'subscription';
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
  /** Сайт разового AEO-отчёта; null — не сканировали или старый заказ. */
  siteUrl?: string | null;
  createdAt: string;
  /** Способ уже выставленного счёта; нужен при возврате к оплате. */
  provider?: string;
  /** true — по заказу уже есть адрес или номер ручного счёта. */
  pending?: boolean;
}

export interface OrderResponse {
  ok: boolean;
  reused?: boolean;
  order?: MarketplaceOrderDto;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Checkout: счёт, промокод, статус                                           */
/* -------------------------------------------------------------------------- */

export type CheckoutMethodDto = 'blockbee' | 'manual';

export interface BankRequisitesDto {
  recipient: string;
  bank: string | null;
  iban: string;
  swift: string | null;
}

export interface CryptoInvoiceDto {
  address: string;
  qr: string;
  coin: string;
  asset: string;
  network: string;
  expiresAt: string;
  minimumCoin: number;
}

export interface BankInvoiceDto {
  reference: string;
  /**
   * null — реквизиты ещё не заданы в env. Тогда модалка честно говорит, что их
   * пришлёт менеджер, а не показывает выдуманный IBAN.
   */
  requisites: BankRequisitesDto | null;
}

export interface CheckoutInvoiceDto {
  orderId: string;
  method: CheckoutMethodDto;
  tier: MarketplaceTier;
  termDays: number | null;
  amountUsd: number;
  discountUsd: number;
  promoCode: string | null;
  crypto?: CryptoInvoiceDto;
  bank?: BankInvoiceDto;
}

export interface CheckoutResponse {
  ok: boolean;
  invoice?: CheckoutInvoiceDto;
  /** `CRYPTO_UNAVAILABLE` | `METHOD_CONFLICT` | `PROMO_REJECTED`… */
  code?: string;
  reason?: string;
  error?: string;
}

export interface PromoPreviewResponse {
  ok: boolean;
  code?: string;
  percent?: number;
  discountUsd?: number;
  amountUsd?: number;
  /** `unknown` | `expired` | `tier` | `limit` | `empty`. */
  reason?: string;
  error?: string;
}

export interface OrderStatusDto {
  id: string;
  status: string;
  tier: MarketplaceTier;
  provider: string;
  amountUsd: number;
  discountUsd: number;
  promoCode: string | null;
  termDays: number | null;
  /** Сайт разового AEO-отчёта; null — не сканировали или старый заказ. */
  siteUrl?: string | null;
  createdAt: string;
  grantedAt: string | null;
  grantExpiresAt: string | null;
}

export interface OrderStatusResponse {
  ok: boolean;
  order?: OrderStatusDto;
  install?: { status: string; expiresAt: string | null } | null;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Agent OS: подписка, кредиты, доступ                                        */
/* -------------------------------------------------------------------------- */

export interface OsAccessDto {
  state: 'trial' | 'active' | 'past_due' | 'expired' | 'revoked' | 'none';
  os: boolean;
  canOpenDashboard: boolean;
  canBuyAgents: boolean;
  periodEnd: string | null;
  graceEndsAt: string | null;
  blocked: boolean;
}

export interface OsSubscriptionDto {
  id: string;
  planId: string;
  status: 'trial' | 'active' | 'past_due' | 'expired' | 'revoked';
  periodStart: string;
  periodEnd: string;
  trialEndsAt: string | null;
  seats: number | null;
  cancelAtPeriodEnd: boolean;
}

export interface OsCreditsDto {
  /** product_id SKU `os-base`: общий пул аккаунта. */
  productId: string;
  limit: number;
  used: number;
  remaining: number;
  /** `YYYY-MM-DD`, начало месяца UTC. */
  periodDate: string;
}

export interface AccessResponse {
  ok: boolean;
  access?: OsAccessDto;
  subscription?: OsSubscriptionDto | null;
  credits?: OsCreditsDto | null;
  os?: { slug: string; priceUsd: number; termDays: number | null } | null;
  error?: string;
}
