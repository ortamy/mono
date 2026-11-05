export * from './types';
export { FUNNEL_DEFINITIONS, funnelDefinition } from './definitions';
export { buildFunnelsReport, computeFunnelSnapshot, hashEmailIdentity } from './aggregate';
export { buildInsightFacts, deriveFunnelInsights } from './insights';
export { buildHealthFacts, computeFunnelHealth } from './health';
export { markAeoFulfilled } from './actions';
export type { FulfillFailure, FulfillResult } from './actions';

import type { FunnelWindow } from './types';

const WINDOWS: readonly FunnelWindow[] = [7, 30, 90];

/** `?window=` приходит строкой: неизвестное значение — дефолт, а не падение. */
export function parseFunnelWindow(value: unknown, fallback: FunnelWindow = 30): FunnelWindow {
  const parsed = Number(value);
  return (WINDOWS as readonly number[]).includes(parsed) ? (parsed as FunnelWindow) : fallback;
}
