import type { MarketplaceLimits, MarketplaceTier } from './types';

/**
 * Возможности тарифа — единственный источник правды для UI и сервера.
 *
 * Промпт лишь объясняет модели, чего от неё ждут. Доступ к артефактам и
 * инструментам проверяет код: если capability нет, сервер не создаёт строку
 * `agent_artifacts` и не отдаёт инструмент модели, даже если та попросила.
 */

export type MarketplaceCapability =
  | 'dom-snapshot'
  | 'semantic-fixes'
  | 'llms-txt'
  | 'jsonld'
  | 'capability-manifest'
  | 'acceptance-mode'
  | 'orchestration-mode'
  | 'priority-queue';

export const TIER_CAPABILITIES: Readonly<Record<MarketplaceTier, readonly MarketplaceCapability[]>> = {
  standard: ['dom-snapshot'],
  mindful: ['dom-snapshot', 'semantic-fixes', 'llms-txt', 'acceptance-mode'],
  'super-smart': [
    'dom-snapshot',
    'semantic-fixes',
    'llms-txt',
    'jsonld',
    'capability-manifest',
    'acceptance-mode',
    'orchestration-mode',
    'priority-queue',
  ],
};

/**
 * Безопасные умолчания, если в БД лежит битый `limits`.
 *
 * Пустой набор — fail closed: неожиданное значение не должно открыть безлимит.
 */
export const SAFE_LIMITS: MarketplaceLimits = {
  runsPerMonth: 0,
  safetyRunsPerDay: 0,
  maxPagesPerRun: 0,
  artifacts: [],
  modes: [],
  maxOutputTokens: 1200,
};

export function capabilitiesFor(tier: MarketplaceTier): readonly MarketplaceCapability[] {
  return TIER_CAPABILITIES[tier];
}

export function hasCapability(
  tier: MarketplaceTier,
  capability: MarketplaceCapability,
): boolean {
  return TIER_CAPABILITIES[tier].includes(capability);
}

function numberOrNull(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

function stringArray(value: unknown, max = 20): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 80);
    if (trimmed) result.push(trimmed);
    if (result.length >= max) break;
  }
  return result;
}

/**
 * Нормализация `marketplace_tiers.limits` из JSONB.
 *
 * Явно различаем `null` (безлимит) и `undefined` (поле не задано). Поле не
 * задано — это ноль, а не безлимит: битая конфигурация не должна раздавать
 * бесплатные прогоны.
 */
export function normalizeLimits(value: unknown): MarketplaceLimits {
  if (!value || typeof value !== 'object') return { ...SAFE_LIMITS };
  const input = value as Record<string, unknown>;

  const rawRuns = input.runsPerMonth;
  const runsPerMonth =
    rawRuns === null
      ? null
      : typeof rawRuns === 'number' && Number.isFinite(rawRuns) && rawRuns >= 0
        ? Math.round(rawRuns)
        : 0;

  const maxOutputTokens = numberOrNull(input.maxOutputTokens);
  const maxPagesPerRun = numberOrNull(input.maxPagesPerRun);

  return {
    runsPerMonth,
    safetyRunsPerDay:
      input.safetyRunsPerDay === null ? null : (numberOrNull(input.safetyRunsPerDay) ?? 0),
    maxPagesPerRun:
      input.maxPagesPerRun === null ? null : (maxPagesPerRun ?? 0),
    artifacts: stringArray(input.artifacts),
    modes: stringArray(input.modes),
    maxOutputTokens: maxOutputTokens ?? SAFE_LIMITS.maxOutputTokens,
  };
}

/** Квота исчерпана? `used` — количество прогонов за период. */
export function quotaExhausted(limits: MarketplaceLimits, used: number): boolean {
  if (limits.runsPerMonth === null) return false;
  return used >= limits.runsPerMonth;
}
