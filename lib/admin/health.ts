import {
  ACTIVE_ACCOUNTS_TARGET_PCT,
  CONVERSION_TARGET_PCT,
  HEALTH_SCORE_VERSION,
  HEALTH_WEIGHTS,
  MRR_TARGET_USD,
  PAID_CLIENTS_TARGET,
} from './health-config';
import type {
  HealthBand,
  HealthComponentScore,
  HealthScore,
} from './metrics-types';

/**
 * Детерминированная оценка здоровья продукта.
 *
 * Почему отдельным модулем, а не внутри `buildAdminMetrics`:
 *   • формулу можно тестировать как чистую функцию, без Supabase и времени;
 *   • UI и будущий агент получают один и тот же результат, а не две версии
 *     «примерно той же» арифметики;
 *   • LLM не участвует в оценке. Модель может объяснить цифры, но не имеет
 *     права их придумывать — иначе «health score» превращается в мнение.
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
}

function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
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

export function computeHealthScore(input: HealthInput): HealthScore {
  const leadScore = deltaScore(input.leadsDeltaPct);
  const registrationScore = deltaScore(input.registrationsDeltaPct);
  const growthInsufficient = leadScore.insufficientData && registrationScore.insufficientData;

  // Выручка: половина — платные клиенты к цели, половина — MRR к ориентиру.
  const paidRatio = PAID_CLIENTS_TARGET > 0 ? (input.billablePaidClients / PAID_CLIENTS_TARGET) * 100 : 100;
  const mrrRatio = MRR_TARGET_USD > 0 ? (input.mrr / MRR_TARGET_USD) * 100 : 100;
  const revenueScore = Math.round(clamp(paidRatio * 0.5 + mrrRatio * 0.5));

  // Конверсия: активная (без просроченных) относительно цели.
  const conversionInsufficient = input.totalAccounts <= 0;
  const conversionScore = conversionInsufficient
    ? 50
    : Math.round(clamp((input.activePaidConversionPct / CONVERSION_TARGET_PCT) * 100));

  // Вовлечённость: доля аккаунтов с диалогом за 30 дней.
  const engagementInsufficient = input.totalAccounts <= 0;
  const engagementScore = engagementInsufficient
    ? 50
    : Math.round(clamp((input.activeRatioPct / ACTIVE_ACCOUNTS_TARGET_PCT) * 100));

  // Операции: штрафы за ожидание HITL, ошибки, предупреждения и файловый режим.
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

  const components: HealthComponentScore[] = [
    { id: 'revenue', score: revenueScore, weight: HEALTH_WEIGHTS.revenue, insufficientData: false },
    {
      id: 'growth',
      score: growthInsufficient
        ? 50
        : Math.round((leadScore.score + registrationScore.score) / 2),
      weight: HEALTH_WEIGHTS.growth,
      insufficientData: growthInsufficient,
    },
    {
      id: 'conversion',
      score: conversionScore,
      weight: HEALTH_WEIGHTS.conversion,
      insufficientData: conversionInsufficient,
    },
    {
      id: 'engagement',
      score: engagementScore,
      weight: HEALTH_WEIGHTS.engagement,
      insufficientData: engagementInsufficient,
    },
    {
      id: 'operations',
      score: operationsScore,
      weight: HEALTH_WEIGHTS.operations,
      insufficientData: false,
    },
  ];

  const weighted = components.reduce(
    (total, component) => total + component.score * component.weight,
    0,
  );
  const score = Math.round(clamp(weighted / 100));

  return {
    score,
    band: healthBandOf(score),
    version: HEALTH_SCORE_VERSION,
    components,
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
      components.some((component) => component.insufficientData),
  };
}
