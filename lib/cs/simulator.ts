import { hash01, hashRange, round } from './hash';
import type { CsAction, RootCause, Segment, SkillId } from './types';

/**
 * Synthetic outcome model.
 *
 * Honest boundary: this repo has no outbound email/telephony channel and no
 * production churn feed, so the officer cannot observe real client behavior
 * after an action. Instead of pretending a send happened, the officer records a
 * `simulated` execution and this module produces a deterministic outcome from
 * the client's hidden cause and the chosen action. The same `OutcomeRecord`
 * shape can later be filled by a real 30-day follow-up job.
 *
 * The hidden cause is correlated with, but not identical to, the cause the
 * officer infers (70% match, 30% noise). That is what makes the learning loop
 * meaningful: a playbook cannot win by echoing its own inference.
 */

export const HIDDEN_CAUSES: readonly RootCause[] = [
  'attendance_decline',
  'onboarding_gap',
  'seat_idle',
  'renewal_risk',
  'billing_risk',
  'expansion',
];

/**
 * Base effectiveness of each action against the *real* cause. Values are
 * hand-set, not fitted to data: they encode domain sense (a training session
 * fixes onboarding; a billing follow-up fixes an overdue invoice).
 */
const EFFECTIVENESS: Record<RootCause, Partial<Record<CsAction, number>>> = {
  attendance_decline: {
    training_session: 0.78,
    in_app_nudge: 0.62,
    email: 0.42,
    call: 0.45,
    qbr: 0.3,
    billing_followup: 0.05,
  },
  onboarding_gap: {
    training_session: 0.8,
    email: 0.55,
    in_app_nudge: 0.5,
    call: 0.45,
    qbr: 0.25,
    billing_followup: 0.05,
  },
  seat_idle: {
    in_app_nudge: 0.7,
    training_session: 0.62,
    email: 0.48,
    call: 0.4,
    qbr: 0.25,
    billing_followup: 0.05,
  },
  renewal_risk: {
    qbr: 0.8,
    call: 0.66,
    email: 0.4,
    training_session: 0.35,
    in_app_nudge: 0.3,
    billing_followup: 0.1,
  },
  billing_risk: {
    billing_followup: 0.82,
    call: 0.55,
    email: 0.35,
    qbr: 0.2,
    in_app_nudge: 0.1,
    training_session: 0.05,
  },
  expansion: {
    qbr: 0.72,
    email: 0.48,
    call: 0.4,
    training_session: 0.2,
    in_app_nudge: 0.15,
    billing_followup: 0.05,
  },
};

export interface SimulationInput {
  clientId: string;
  segment: Segment;
  skillId: SkillId;
  action: CsAction;
  riskScore: number;
  inferredCause: RootCause;
  cycle: number;
}

export interface SimulationResult {
  outcome: 'success' | 'failure';
  /** pp of attendance for recovery skills; 1 = invoice recovered / seat added. */
  observedDelta: number;
  note: string;
  hiddenCause: RootCause;
  effectiveness: number;
  roll: number;
}

export function hiddenCauseFor(clientId: string, inferred: RootCause): RootCause {
  const match = hash01(`hidden-cause:${clientId}`);
  if (match < 0.7) return inferred;
  const index = Math.floor(hash01(`noise-cause:${clientId}`) * HIDDEN_CAUSES.length);
  return HIDDEN_CAUSES[Math.min(index, HIDDEN_CAUSES.length - 1)];
}

function deltaFor(input: SimulationInput, success: boolean, roll: number): number {
  if (!success) {
    if (input.skillId === 'billing_rescue' || input.skillId === 'expansion') return 0;
    return -round(hashRange(`fail-delta:${input.clientId}:${input.cycle}`, 1, 6), 1);
  }

  if (input.skillId === 'billing_rescue') return 1;
  if (input.skillId === 'expansion') return 1;

  const base = hashRange(`win-delta:${input.clientId}:${input.action}:${input.cycle}`, 8, 20);
  // A stronger risk signal means a real recovery is worth more, but it is also
  // harder; the multiplier keeps deltas plausible instead of always +20.
  const multiplier = 0.7 + roll * 0.6;
  return round(base * multiplier, 1);
}

export function simulateOutcome(input: SimulationInput): SimulationResult {
  const hiddenCause = hiddenCauseFor(input.clientId, input.inferredCause);
  const table = EFFECTIVENESS[hiddenCause];
  const effectiveness = table[input.action] ?? 0.3;
  const difficulty = 0.95 - (Math.min(100, Math.max(0, input.riskScore)) / 100) * 0.25;
  const roll = hash01(`outcome:${input.clientId}:${input.action}:${input.cycle}`);
  const success = roll < effectiveness * difficulty;
  const observedDelta = deltaFor(input, success, roll);

  const note = success
    ? `Simulated win: ${input.action} addressed ${hiddenCause} for ${input.segment} (roll ${round(roll, 2)} < ${round(effectiveness * difficulty, 2)}).`
    : `Simulated miss: ${input.action} did not address ${hiddenCause} for ${input.segment} (roll ${round(roll, 2)} >= ${round(effectiveness * difficulty, 2)}).`;

  return {
    outcome: success ? 'success' : 'failure',
    observedDelta,
    note,
    hiddenCause,
    effectiveness,
    roll,
  };
}
