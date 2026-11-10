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
  /*
   * Standard отдаёт один машиночитаемый файл — JSON-LD. Решение владельца
   * перед запуском: без файлов у AX-дизайнера не остаётся осязаемого
   * результата, а отчёт до появления отдельного экрана истории был невидим.
   * llms.txt и capability-манифест остаются за Mindful/Super Smart.
   */
  standard: ['dom-snapshot', 'jsonld'],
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
  // Кредиты не «безлимитны» даже в безопасном наборе: 0 закрывает запуск.
  creditsPerMonth: 0,
  maxCreditsPerRun: 1,
  maxToolCallsPerRun: 0,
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

/**
 * Вид артефакта → нужная capability.
 *
 * Ключи совпадают с `ArtifactKind` (`lib/agents/action-types.ts`) — это
 * структурный контракт, а не импорт: marketplace не должен зависеть от ролей,
 * иначе каталог потянет за собой промпты и `node:fs`. Добавили вид артефакта —
 * добавьте строку сюда; тест `ax-designer` сверяет, что каждый вид покрыт.
 */
export const ARTIFACT_CAPABILITY: Readonly<
  Record<'jsonld' | 'llms_txt' | 'capability_manifest', MarketplaceCapability>
> = {
  jsonld: 'jsonld',
  llms_txt: 'llms-txt',
  capability_manifest: 'capability-manifest',
};

/** Разрешён ли тарифом конкретный файл пакета. */
export function canProduceArtifact(
  tier: MarketplaceTier,
  kind: keyof typeof ARTIFACT_CAPABILITY,
): boolean {
  return hasCapability(tier, ARTIFACT_CAPABILITY[kind]);
}

/**
 * Режим запуска AX-дизайнера и его минимальный тариф.
 *
 * `contract` — базовый: он не открывает ни артефактов сверх тарифа, ни приёмки.
 * Остальные два — платные возможности: `acceptance-mode` (Mindful) и
 * `orchestration-mode` (Super Smart).
 */
export type AgentRunMode = 'contract' | 'acceptance' | 'orchestration';

export function canUseAgentMode(tier: MarketplaceTier, mode: AgentRunMode): boolean {
  if (mode === 'contract') return true;
  if (mode === 'acceptance') return hasCapability(tier, 'acceptance-mode');
  return hasCapability(tier, 'orchestration-mode');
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

  // Кредиты: `null` — «не настроено», а не безлимит. Кредит — это деньги,
  // поэтому явного `null`-безлимита здесь нет: значение либо число, либо
  // отсутствие (лимит выведется из runsPerMonth, а если и там null — 0).
  const creditsPerMonth =
    typeof input.creditsPerMonth === 'number' &&
    Number.isFinite(input.creditsPerMonth) &&
    input.creditsPerMonth >= 0
      ? Math.round(input.creditsPerMonth)
      : null;

  return {
    runsPerMonth,
    creditsPerMonth,
    maxCreditsPerRun: numberOrNull(input.maxCreditsPerRun),
    maxToolCallsPerRun: numberOrNull(input.maxToolCallsPerRun),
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
