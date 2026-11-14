import {
  ACTIVE_ACCOUNTS_TARGET_PCT,
  B2A_AVAILABILITY_TARGET_PCT,
  B2A_CALLS_TARGET_30D,
  B2A_PAYERS_TARGET_30D,
  B2A_REVENUE_TARGET_USD_30D,
  B2A_SETTLE_TARGET_PCT,
  CONVERSION_TARGET_PCT,
  HEALTH_GROUP_WEIGHTS,
  HEALTH_SCORE_VERSION,
  HEALTH_WEIGHTS,
  MRR_TARGET_USD,
  PAID_CLIENTS_TARGET,
  RETENTION_TARGET_PCT,
} from './health-config';
import type {
  HealthBand,
  HealthCap,
  HealthComponentScore,
  HealthGroupScore,
  HealthScore,
} from './metrics-types';

/**
 * Детерминированная оценка здоровья продукта (Health Score v2).
 *
 * Почему отдельным модулем, а не внутри `buildAdminMetrics`:
 *   • формулу можно тестировать как чистую функцию, без Supabase и времени;
 *   • UI и будущий агент получают один и тот же результат, а не две версии
 *     «примерно той же» арифметики;
 *   • LLM не участвует в оценке. Модель может объяснить цифры, но не имеет
 *     права их придумывать — иначе «health score» превращается в мнение.
 *
 * v2: три группы — B2B, B2A, Ops. Внутри B2B — пять компонентов; B2A считается
 * по settle rate, спросу, плательщикам и USDC; Ops — по ошибкам, HITL и
 * свежести данных. Поверх — жёсткие caps, которые нельзя перекрыть ростом
 * других групп.
 *
 * Все входы — уже посчитанные срезы `AdminMetrics`. Функция ничего не читает и
 * не бросает: нехватка данных даёт нейтральные 50 и флаг `insufficientData`,
 * а не ноль и не падение дашборда.
 */

export interface HealthInput {
  mrr: number;
  billablePaidClients: number;
  totalAccounts: number;
  expiredAccounts: number;
  expiringAccounts: number;
  activePaidConversionPct: number;
  activeRatioPct: number;
  leadsDeltaPct: number | null;
  registrationsDeltaPct: number | null;
  waitingNow: number;
  errors: number;
  llmRequests: number;
  warningsCount: number;
  storageMode: 'supabase' | 'file';

  /* ------------------------------- B2A -------------------------------- */
  /** Настроен ли приём x402 (`X402_PAY_TO`). false — роут отвечает 503. */
  b2aConfigured: boolean;
  /** `unavailable` — журнал не прочитан; это не «ноль продаж». */
  b2aSource: 'supabase' | 'unavailable';
  b2aRevenue30dUsd: number;
  b2aCalls24h: number;
  b2aCalls30d: number;
  b2aFailed24h: number;
  /** null — попыток не было; это не 0%. */
  b2aSettleRate24hPct: number | null;
  b2aUniquePayers30d: number;
  b2aLastSettledAt: string | null;
  /**
   * Доступность API из проб. До этапа 3 проб нет — `null`, компонент честно
   * помечается `insufficientData`, а не притворяется здоровым.
   */
  b2aAvailabilityPct: number | null;
}

function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Целевой процент: 100 при достижении цели, 0 при нуле. */
function targetScore(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0) return 50;
  return Math.round(clamp((value / target) * 100));
}

/**
 * Дельта в процентах → 0–100.
 *
 * 0% — ровно половина шкалы, +50% и выше — максимум, −50% и ниже — ноль.
 * `null` означает «сравнивать не с чем» (прошлое окно пустое): это не провал,
 * поэтому нейтральные 50 и пометка `insufficientData`.
 */
function deltaScore(delta: number | null): { score: number; insufficientData: boolean } {
  if (delta === null || !Number.isFinite(delta)) {
    return { score: 50, insufficientData: true };
  }
  return { score: Math.round(clamp(50 + delta)), insufficientData: false };
}

/** Полоса оценки. Пороги те же, что в подписях UI: 40 / 60 / 80. */
export function healthBandOf(score: number): HealthBand {
  if (score < 40) return 'critical';
  if (score < 60) return 'watch';
  if (score < 80) return 'stable';
  return 'strong';
}

function hoursSince(iso: string | null, nowMs: number): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.max(0, (nowMs - ms) / (60 * 60 * 1000)) : null;
}

function weightedScore(items: readonly { score: number; weight: number }[]): number {
  const totalWeight = items.reduce((total, item) => total + item.weight, 0);
  if (totalWeight <= 0) return 50;
  const sum = items.reduce((total, item) => total + item.score * item.weight, 0);
  return Math.round(clamp(sum / totalWeight));
}

export function computeHealthScore(input: HealthInput, nowMs = Date.now()): HealthScore {
  /* ------------------------------- B2B -------------------------------- */

  const leadScore = deltaScore(input.leadsDeltaPct);
  const registrationScore = deltaScore(input.registrationsDeltaPct);
  const growthInsufficient = leadScore.insufficientData && registrationScore.insufficientData;

  const paidRatio =
    PAID_CLIENTS_TARGET > 0 ? (input.billablePaidClients / PAID_CLIENTS_TARGET) * 100 : 100;
  const mrrRatio = MRR_TARGET_USD > 0 ? (input.mrr / MRR_TARGET_USD) * 100 : 100;
  const revenueScore = Math.round(clamp(paidRatio * 0.5 + mrrRatio * 0.5));

  const conversionInsufficient = input.totalAccounts <= 0;
  const conversionScore = conversionInsufficient
    ? 50
    : Math.round(clamp((input.activePaidConversionPct / CONVERSION_TARGET_PCT) * 100));

  // Удержание: доля живых платных среди тех, кто платил. Истекающие ещё не
  // потеряны, поэтому в знаменатель не идут — иначе нормальное продление
  // выглядело бы провалом.
  const paidBase = input.billablePaidClients + input.expiredAccounts;
  const retentionInsufficient = paidBase <= 0;
  const retentionPct = paidBase > 0 ? (input.billablePaidClients / paidBase) * 100 : 0;
  const retentionScore = retentionInsufficient
    ? 50
    : Math.round(clamp((retentionPct / RETENTION_TARGET_PCT) * 100));

  const engagementInsufficient = input.totalAccounts <= 0;
  const engagementScore = engagementInsufficient
    ? 50
    : Math.round(clamp((input.activeRatioPct / ACTIVE_ACCOUNTS_TARGET_PCT) * 100));

  const components: HealthComponentScore[] = [
    { id: 'revenue', score: revenueScore, weight: HEALTH_WEIGHTS.revenue, insufficientData: false },
    {
      id: 'conversion',
      score: conversionScore,
      weight: HEALTH_WEIGHTS.conversion,
      insufficientData: conversionInsufficient,
    },
    {
      id: 'retention',
      score: retentionScore,
      weight: HEALTH_WEIGHTS.retention,
      insufficientData: retentionInsufficient,
    },
    {
      id: 'engagement',
      score: engagementScore,
      weight: HEALTH_WEIGHTS.engagement,
      insufficientData: engagementInsufficient,
    },
    {
      id: 'growth',
      score: growthInsufficient
        ? 50
        : Math.round((leadScore.score + registrationScore.score) / 2),
      weight: HEALTH_WEIGHTS.growth,
      insufficientData: growthInsufficient,
    },
  ];

  const b2bScore = weightedScore(components);
  const b2bInsufficient = components.some((component) => component.insufficientData);

  /* ------------------------------- B2A -------------------------------- */

  const b2aUnavailable = input.b2aSource === 'unavailable';
  const attempts24h = input.b2aCalls24h + input.b2aFailed24h;

  // Доступность: до этапа 3 проб нет. 50 + insufficientData — «не знаем», а не
  // «всё хорошо».
  const availabilityInsufficient = input.b2aAvailabilityPct === null;
  const availabilityScore = availabilityInsufficient
    ? 50
    : targetScore(input.b2aAvailabilityPct as number, B2A_AVAILABILITY_TARGET_PCT);

  // Settle rate: при малой выборке (<5 попыток) это ещё не сигнал.
  const settleInsufficient =
    b2aUnavailable || input.b2aSettleRate24hPct === null || attempts24h < 5;
  const settleScore = settleInsufficient
    ? 50
    : targetScore(input.b2aSettleRate24hPct as number, B2A_SETTLE_TARGET_PCT);

  const demandInsufficient = b2aUnavailable;
  const demandScore = b2aUnavailable
    ? 50
    : targetScore(input.b2aCalls30d, B2A_CALLS_TARGET_30D);

  const payersInsufficient = b2aUnavailable;
  const payersScore = b2aUnavailable
    ? 50
    : targetScore(input.b2aUniquePayers30d, B2A_PAYERS_TARGET_30D);

  const revenueB2aInsufficient = b2aUnavailable;
  const revenueB2aScore = b2aUnavailable
    ? 50
    : targetScore(input.b2aRevenue30dUsd, B2A_REVENUE_TARGET_USD_30D);

  const b2aComponents = [
    { score: availabilityScore, weight: 25, insufficientData: availabilityInsufficient },
    { score: settleScore, weight: 25, insufficientData: settleInsufficient },
    { score: demandScore, weight: 20, insufficientData: demandInsufficient },
    { score: payersScore, weight: 15, insufficientData: payersInsufficient },
    { score: revenueB2aScore, weight: 15, insufficientData: revenueB2aInsufficient },
  ];

  let b2aScore = weightedScore(b2aComponents);
  const b2aInsufficient = b2aComponents.some((component) => component.insufficientData);

  /* ------------------------------ Caps -------------------------------- */

  const caps: HealthCap[] = [];
  if (!input.b2aConfigured) {
    caps.push({ id: 'x402-disabled', limit: 20, applied: true });
    b2aScore = Math.min(b2aScore, 20);
  } else {
    caps.push({ id: 'x402-disabled', limit: 20, applied: false });
  }

  const settleCapApplied =
    attempts24h >= 10 &&
    input.b2aSettleRate24hPct !== null &&
    input.b2aSettleRate24hPct < 80;
  if (settleCapApplied) b2aScore = Math.min(b2aScore, 60);
  caps.push({ id: 'settle-rate', limit: 60, applied: settleCapApplied });

  const lastSettledHours = hoursSince(input.b2aLastSettledAt, nowMs);
  const silentCapApplied =
    input.b2aFailed24h > 0 && (lastSettledHours === null || lastSettledHours >= 72);
  if (silentCapApplied) b2aScore = Math.min(b2aScore, 50);
  caps.push({ id: 'no-settle-72h', limit: 50, applied: silentCapApplied });

  /* ------------------------------- Ops -------------------------------- */

  const errorRatePct =
    input.llmRequests > 0
      ? (input.errors / input.llmRequests) * 100
      : input.errors > 0
        ? 100
        : 0;
  let operationsScore = 100;
  if (input.waitingNow > 0) operationsScore -= Math.min(30, 10 + input.waitingNow * 5);
  operationsScore -= Math.min(30, errorRatePct * 1.5);
  operationsScore -= Math.min(25, input.warningsCount * 5);
  if (input.storageMode === 'file') operationsScore -= 10;
  operationsScore = Math.round(clamp(operationsScore));

  /* ------------------------------ Итог -------------------------------- */

  const groups: HealthGroupScore[] = [
    {
      id: 'b2b',
      score: b2bScore,
      weight: HEALTH_GROUP_WEIGHTS.b2b,
      insufficientData: b2bInsufficient,
    },
    {
      id: 'b2a',
      score: b2aScore,
      weight: HEALTH_GROUP_WEIGHTS.b2a,
      insufficientData: b2aInsufficient,
    },
    {
      id: 'ops',
      score: operationsScore,
      weight: HEALTH_GROUP_WEIGHTS.ops,
      insufficientData: false,
    },
  ];

  const weighted = groups.reduce((total, group) => total + group.score * group.weight, 0);
  let score = Math.round(clamp(weighted / 100));
  // Выключенный приём платежей — не «среднее здоровье»: итог тоже не должен
  // выглядеть нормальным, пока x402 не настроен.
  if (!input.b2aConfigured) score = Math.min(score, 55);

  return {
    score,
    band: healthBandOf(score),
    version: HEALTH_SCORE_VERSION,
    components,
    groups,
    caps,
    b2aConfigured: input.b2aConfigured,
    billablePaidClients: Math.max(0, Math.trunc(input.billablePaidClients)),
    paidTarget: PAID_CLIENTS_TARGET,
    totalAccounts: Math.max(0, Math.trunc(input.totalAccounts)),
    expiredAccounts: Math.max(0, Math.trunc(input.expiredAccounts)),
    expiringAccounts: Math.max(0, Math.trunc(input.expiringAccounts)),
    activePaidConversionPct: clamp(input.activePaidConversionPct),
    activeRatioPct: clamp(input.activeRatioPct),
    lowConfidence:
      input.storageMode === 'file' ||
      input.warningsCount > 0 ||
      groups.some((group) => group.insufficientData),
  };
}
