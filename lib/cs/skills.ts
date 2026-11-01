import type { CsAction, RootCause, Segment, SkillId } from './types';

/**
 * The officer's skills.
 *
 * A skill is not a prompt snippet: it is a play with an allowed set of actions,
 * a default strategy and guardrails. The playbook stores mutable copies (weight,
 * enablement, preferred action, learned rules); this catalog is the immutable
 * blueprint and the allowlist for anything a model proposes.
 */

export interface SkillDefinition {
  id: SkillId;
  label: string;
  cause: RootCause;
  actions: CsAction[];
  preferredAction: CsAction;
  defaultWeight: number;
  strategy: string;
  guardrails: string[];
  segmentBias: Partial<Record<Segment, number>>;
}

export const SKILLS: readonly SkillDefinition[] = [
  {
    id: 'attendance_recovery',
    label: 'Attendance recovery',
    cause: 'attendance_decline',
    actions: ['training_session', 'in_app_nudge', 'email', 'call'],
    preferredAction: 'training_session',
    defaultWeight: 1,
    strategy:
      'When attendance falls for two consecutive weeks, book a short working session that fixes the workflow blocker, then follow up in-app. A generic "are you okay?" email is the fallback, not the first move.',
    guardrails: [
      'Name the actual attendance figures; never guess a reason the data does not show.',
      'Do not promise additional seats, discounts or a new plan.',
    ],
    segmentBias: { smb: 1.05, 'mid-market': 1, enterprise: 0.95 },
  },
  {
    id: 'onboarding_completion',
    label: 'Onboarding completion',
    cause: 'onboarding_gap',
    actions: ['training_session', 'email', 'call'],
    preferredAction: 'training_session',
    defaultWeight: 1,
    strategy:
      'Incomplete onboarding predicts churn more reliably than low usage. Offer a guided setup session for the specific unfinished seats, then confirm completion before the next renewal window.',
    guardrails: [
      'Do not claim onboarding is complete until every seat flag is true.',
      'Keep the message to one concrete missing step.',
    ],
    segmentBias: { smb: 1.1, 'mid-market': 1, enterprise: 0.9 },
  },
  {
    id: 'seat_utilization',
    label: 'Seat utilization',
    cause: 'seat_idle',
    actions: ['in_app_nudge', 'email', 'training_session'],
    preferredAction: 'in_app_nudge',
    defaultWeight: 1,
    strategy:
      'Idle seats are paid-for capacity that is not producing value. Nudge the named seats with a one-click task tied to their role, and escalate to a live session only if the seat stays idle after a week.',
    guardrails: [
      'Address named seats, never "your team" in general.',
      'Do not recommend buying more seats while idle seats exist.',
    ],
    segmentBias: { smb: 1, 'mid-market': 1.05, enterprise: 1 },
  },
  {
    id: 'renewal_defense',
    label: 'Renewal defense',
    cause: 'renewal_risk',
    actions: ['qbr', 'call', 'email'],
    preferredAction: 'qbr',
    defaultWeight: 1,
    strategy:
      'Inside 45 days of renewal, run a value review with the numbers the client already has: attendance, active seats and resolved issues. Ask for the renewal explicitly instead of waiting for a silent churn.',
    guardrails: [
      'Use only measured value from the dataset; no extrapolated ROI.',
      'Never imply the price will change.',
    ],
    segmentBias: { smb: 0.95, 'mid-market': 1.05, enterprise: 1.1 },
  },
  {
    id: 'billing_rescue',
    label: 'Billing rescue',
    cause: 'billing_risk',
    actions: ['billing_followup', 'call', 'email'],
    preferredAction: 'billing_followup',
    defaultWeight: 1,
    strategy:
      'An overdue invoice blocks the account more than any product issue. Send a factual billing follow-up, offer a short call if the invoice is disputed, and do not bundle product upsells into the same message.',
    guardrails: [
      'Do not discuss amounts that are not in the invoice status.',
      'No threats, no service suspension before a human confirms.',
    ],
    segmentBias: { smb: 1.1, 'mid-market': 1, enterprise: 0.95 },
  },
  {
    id: 'expansion',
    label: 'Expansion',
    cause: 'expansion',
    actions: ['qbr', 'email'],
    preferredAction: 'qbr',
    defaultWeight: 0.8,
    strategy:
      'Only expand clients with healthy attendance, no idle seats, a paid invoice and more than 60 days to renewal. Lead with the outcome they already measured, then ask about a second team or location.',
    guardrails: [
      'Never expand a client with an overdue invoice or idle seats.',
      'No discount talk in an expansion conversation.',
    ],
    segmentBias: { smb: 1, 'mid-market': 1.1, enterprise: 1.05 },
  },
];

export const SKILL_BY_ID: ReadonlyMap<SkillId, SkillDefinition> = new Map(
  SKILLS.map((skill) => [skill.id, skill]),
);

export const SKILL_BY_CAUSE: ReadonlyMap<RootCause, SkillDefinition> = new Map(
  SKILLS.map((skill) => [skill.cause, skill]),
);

export const ACTION_LABELS: Record<CsAction, string> = {
  email: 'email',
  call: 'phone call',
  in_app_nudge: 'in-app nudge',
  training_session: 'training session',
  qbr: 'quarterly value review',
  billing_followup: 'billing follow-up',
};

export function isSkillId(value: string): value is SkillId {
  return SKILL_BY_ID.has(value as SkillId);
}

export function isAction(value: string): value is CsAction {
  return value in ACTION_LABELS;
}
