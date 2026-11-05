/**
 * Pure ROI math for the /ai-agents/clinics-hotels calculator.
 *
 * Kept outside the client component so the assumptions are easy to read, test,
 * and change without touching JSX. All outputs are estimates: the capture rate
 * is a user-facing assumption, not a promise.
 */

/** Pilot cost used for payback. Marketing answer to the audit: $400/mo. */
export const AGENTIC_PILOT_COST = 400;
/** Share of missed inquiries the agent is assumed to capture. */
export const AGENTIC_CAPTURE_RATE = 0.6;

export interface AgenticRoiInput {
  /** Missed inquiries per week. */
  missedPerWeek: number;
  /** Average value of one booking, in USD. */
  averageBookingValue: number;
  /** Close rate from inquiry to booking, in percent (0–100). */
  closeRate: number;
}

export interface AgenticRoiResult {
  /** Missed inquiries per month, assuming 52 weeks / 12 months. */
  missedPerMonth: number;
  /** Revenue at risk per month. */
  revenueAtRisk: number;
  /** Revenue recovered at the capture rate. */
  recoveredRevenue: number;
  /** Months to repay the pilot cost; Infinity when recovered revenue is zero. */
  paybackMonths: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function calculateAgenticRoi(input: AgenticRoiInput): AgenticRoiResult {
  const missedPerWeek = clamp(input.missedPerWeek, 0, 200);
  const averageBookingValue = clamp(input.averageBookingValue, 0, 5000);
  const closeRate = clamp(input.closeRate, 0, 100) / 100;

  const missedPerMonth = (missedPerWeek * 52) / 12;
  const revenueAtRisk = missedPerMonth * averageBookingValue * closeRate;
  const recoveredRevenue = revenueAtRisk * AGENTIC_CAPTURE_RATE;
  const paybackMonths = recoveredRevenue > 0 ? AGENTIC_PILOT_COST / recoveredRevenue : Number.POSITIVE_INFINITY;

  return { missedPerMonth, revenueAtRisk, recoveredRevenue, paybackMonths };
}

export function formatUsd(value: number, lang: 'ru' | 'en' = 'en'): string {
  if (!Number.isFinite(value)) return '$0';
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  return `$${Math.round(value).toLocaleString(locale)}`;
}

export function formatMonths(
  value: number,
  monthsLabel: string,
  lessThanMonthLabel: string,
  lang: 'ru' | 'en' = 'en',
): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value < 1) return lessThanMonthLabel;
  const formatted = value.toFixed(1).replace('.', lang === 'ru' ? ',' : '.');
  return `${formatted} ${monthsLabel}`;
}
