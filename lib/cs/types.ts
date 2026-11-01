import { z } from 'zod';

/**
 * Customer Success Officer — shared contracts.
 *
 * The officer is a *local* agent: it reads a deterministic mock portfolio
 * (`data/cs/*.json`), writes an explicit memory of what it tried, and rewrites
 * its own playbook from observed outcomes. Nothing in this module touches the
 * network or the database at import time, so the same code runs from a CLI, a
 * test, or a route handler.
 *
 * Two rules shape the whole module:
 *   1. Numbers come from the dataset, never from the model. The model may
 *      phrase a message; it may not invent a metric.
 *   2. Self-modification is bounded. The playbook is validated by zod and only
 *      the deterministic updater may change weights, enablement and avoids.
 *      A model-proposed rule is just text with a confidence cap.
 */

export const CS_AGENT_SLUG = 'customer-success-officer';
export const CS_STATE_VERSION = 1;

/** Memory is deliberately bounded: the last N episodes, not an infinite log. */
export const MEMORY_MAX_EPISODES = 50;
export const MEMORY_MAX_AVOIDS = 10;
export const MEMORY_MAX_NOTES = 10;
export const PLAYBOOK_MAX_RULES = 20;
export const PLAYBOOK_MAX_CHANGELOG = 20;

export const SEGMENTS = ['smb', 'mid-market', 'enterprise'] as const;
export const segmentSchema = z.enum(SEGMENTS);
export type Segment = z.infer<typeof segmentSchema>;

export const HEALTH_BANDS = ['critical', 'at-risk', 'watch', 'healthy'] as const;
export const healthBandSchema = z.enum(HEALTH_BANDS);
export type HealthBand = z.infer<typeof healthBandSchema>;

/** Root causes the officer can infer from observable signals. */
export const CAUSES = [
  'billing_risk',
  'onboarding_gap',
  'attendance_decline',
  'seat_idle',
  'renewal_risk',
  'expansion',
] as const;
export const causeSchema = z.enum(CAUSES);
export type RootCause = z.infer<typeof causeSchema>;

export const SKILL_IDS = [
  'attendance_recovery',
  'onboarding_completion',
  'seat_utilization',
  'renewal_defense',
  'billing_rescue',
  'expansion',
] as const;
export const skillIdSchema = z.enum(SKILL_IDS);
export type SkillId = z.infer<typeof skillIdSchema>;

export const ACTIONS = [
  'email',
  'call',
  'in_app_nudge',
  'training_session',
  'qbr',
  'billing_followup',
] as const;
export const actionSchema = z.enum(ACTIONS);
export type CsAction = z.infer<typeof actionSchema>;

export const OUTCOMES = ['success', 'failure', 'unknown'] as const;
export const outcomeSchema = z.enum(OUTCOMES);
export type Outcome = z.infer<typeof outcomeSchema>;

/* -------------------------------------------------------------------------- */
/* Dataset (mock, committed)                                                   */
/* -------------------------------------------------------------------------- */

export const clientSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  segment: segmentSchema,
  plan: z.enum(['starter', 'growth', 'scale']),
  mrrUsd: z.number().nonnegative(),
  seatCount: z.number().int().positive(),
  renewalDate: z.string().min(10),
  startedAt: z.string().min(10),
  csm: z.string().min(1),
  invoiceStatus: z.enum(['paid', 'open', 'overdue']),
  onboardingComplete: z.boolean(),
});
export type Client = z.infer<typeof clientSchema>;

export const seatSchema = z.object({
  id: z.string().min(1),
  clientId: z.string().min(1),
  label: z.string().min(1),
  status: z.enum(['active', 'paused', 'churned']),
  assignedAt: z.string().min(10),
  lastActiveAt: z.string().min(10),
  onboardingComplete: z.boolean(),
});
export type Seat = z.infer<typeof seatSchema>;

export const attendanceSchema = z.object({
  seatId: z.string().min(1),
  weekStart: z.string().min(10),
  scheduled: z.number().int().min(0).max(7),
  attended: z.number().int().min(0).max(7),
});
export type AttendanceRecord = z.infer<typeof attendanceSchema>;

export const historyOutcomeSchema = z.object({
  id: z.string().min(1),
  at: z.string().min(10),
  clientId: z.string().min(1),
  clientName: z.string().min(1),
  segment: segmentSchema,
  skillId: skillIdSchema,
  action: actionSchema,
  outcome: z.enum(['success', 'failure']),
  observedDelta: z.number(),
  lesson: z.string().max(240),
  /** Synthetic history is labelled: it was simulated, not observed in production. */
  source: z.literal('synthetic-history'),
});
export type HistoryOutcome = z.infer<typeof historyOutcomeSchema>;

/* -------------------------------------------------------------------------- */
/* Derived analytics                                                           */
/* -------------------------------------------------------------------------- */

export interface Driver {
  signal: string;
  value: string;
  points: number;
}

export interface ClientMetrics {
  clientId: string;
  clientName: string;
  segment: Segment;
  plan: Client['plan'];
  mrrUsd: number;
  csm: string;
  invoiceStatus: Client['invoiceStatus'];
  renewalDate: string;
  renewalInDays: number;
  seatsTotal: number;
  seatsActive: number;
  seatsIdle: number;
  avgAttendancePct: number;
  prevAttendancePct: number;
  attendanceDeltaPp: number;
  idleSeatPct: number;
  onboardingGapPct: number;
  riskScore: number;
  health: HealthBand;
  cause: RootCause;
  drivers: Driver[];
  evidence: string[];
  /** The 1-3 seats that deserve a human look first. */
  seatIds: string[];
}

export interface Portfolio {
  clients: ClientMetrics[];
  totalClients: number;
  totalSeats: number;
  mrrUsd: number;
  atRiskMrrUsd: number;
  byHealth: Record<HealthBand, number>;
}

/* -------------------------------------------------------------------------- */
/* Plans, executions, outcomes                                                 */
/* -------------------------------------------------------------------------- */

export interface Plan {
  id: string;
  cycle: number;
  clientId: string;
  clientName: string;
  segment: Segment;
  health: HealthBand;
  riskScore: number;
  skillId: SkillId;
  action: CsAction;
  priority: number;
  dueInDays: number;
  message: string;
  messageSource: 'template' | 'llm';
  why: string;
  evidence: string[];
  seatIds: string[];
}

export interface Execution {
  planId: string;
  at: string;
  clientId: string;
  action: CsAction;
  /** No outbound channel is configured locally; the action is recorded, not sent. */
  channel: 'simulated';
  status: 'queued';
  message: string;
}

export interface OutcomeRecord {
  planId: string;
  clientId: string;
  clientName: string;
  segment: Segment;
  skillId: SkillId;
  action: CsAction;
  outcome: Exclude<Outcome, 'unknown'>;
  observedDelta: number;
  note: string;
}

/* -------------------------------------------------------------------------- */
/* Memory                                                                      */
/* -------------------------------------------------------------------------- */

export const episodeSchema = z.object({
  id: z.string().min(1),
  cycle: z.number().int().min(0),
  at: z.string().min(10),
  clientId: z.string().min(1),
  clientName: z.string().min(1),
  segment: segmentSchema,
  skillId: skillIdSchema,
  action: actionSchema,
  expected: z.string().max(400),
  outcome: outcomeSchema,
  observedDelta: z.number(),
  lesson: z.string().max(240),
  source: z.enum(['synthetic-history', 'cycle']),
});
export type Episode = z.infer<typeof episodeSchema>;

export const patternSchema = z.object({
  key: z.string().min(1),
  segment: segmentSchema,
  skillId: skillIdSchema,
  action: actionSchema,
  attempts: z.number().int().nonnegative(),
  successes: z.number().int().nonnegative(),
  lastCycle: z.number().int().nonnegative(),
});
export type SkillPattern = z.infer<typeof patternSchema>;

export const avoidSchema = z.object({
  segment: segmentSchema,
  skillId: skillIdSchema,
  action: actionSchema,
  reason: z.string().max(200),
  addedAt: z.string().min(10),
  untilCycle: z.number().int().nonnegative(),
});
export type Avoid = z.infer<typeof avoidSchema>;

export const memorySchema = z.object({
  version: z.literal(CS_STATE_VERSION),
  agent: z.literal(CS_AGENT_SLUG),
  cycle: z.number().int().nonnegative(),
  updatedAt: z.string().min(10),
  episodes: z.array(episodeSchema).max(MEMORY_MAX_EPISODES),
  patterns: z.array(patternSchema),
  avoids: z.array(avoidSchema).max(MEMORY_MAX_AVOIDS),
});
export type CsMemory = z.infer<typeof memorySchema>;

/* -------------------------------------------------------------------------- */
/* Playbook                                                                    */
/* -------------------------------------------------------------------------- */

export const playbookSkillSchema = z.object({
  id: skillIdSchema,
  enabled: z.boolean(),
  /** Bounded: self-modification may nudge, never rewrite the officer's role. */
  weight: z.number().min(0.2).max(1.5),
  preferredAction: actionSchema,
  strategy: z.string().min(10).max(600),
  guardrails: z.array(z.string().min(3).max(200)).max(5),
});
export type PlaybookSkill = z.infer<typeof playbookSkillSchema>;

export const playbookRuleSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().min(10).max(200),
  source: z.enum(['seed', 'history', 'learned', 'llm']),
  confidence: z.number().min(0).max(1),
  evidence: z.number().int().min(0),
  addedAt: z.string().min(10),
});
export type PlaybookRule = z.infer<typeof playbookRuleSchema>;

const thresholdsSchema = z.object({
  attendanceDropPp: z.number().min(1).max(60),
  idleDays: z.number().int().min(7).max(120),
  renewalWindowDays: z.number().int().min(7).max(120),
  maxPlansPerCycle: z.number().int().min(1).max(60),
});

export const playbookSchema = z.object({
  version: z.number().int().positive(),
  agent: z.literal(CS_AGENT_SLUG),
  updatedAt: z.string().min(10),
  historyLearnedAt: z.string().nullable(),
  skills: z.array(playbookSkillSchema),
  rules: z.array(playbookRuleSchema).max(PLAYBOOK_MAX_RULES),
  /** `"<segment>|<skillId>" -> action` picked from observed outcomes. */
  preferences: z.record(z.string(), actionSchema),
  thresholds: thresholdsSchema,
  notes: z.array(z.string().max(200)).max(MEMORY_MAX_NOTES),
  changelog: z
    .array(
      z.object({
        version: z.number().int().positive(),
        at: z.string().min(10),
        change: z.string().max(400),
      }),
    )
    .max(PLAYBOOK_MAX_CHANGELOG),
});
export type CsPlaybook = z.infer<typeof playbookSchema>;
export type CsThresholds = z.infer<typeof thresholdsSchema>;

/* -------------------------------------------------------------------------- */
/* Report                                                                      */
/* -------------------------------------------------------------------------- */

export interface CycleReport {
  agent: typeof CS_AGENT_SLUG;
  cycle: number;
  generatedAt: string;
  asOf: string;
  portfolio: {
    totalClients: number;
    totalSeats: number;
    mrrUsd: number;
    atRiskMrrUsd: number;
    byHealth: Record<HealthBand, number>;
  };
  playbook: {
    versionBefore: number;
    versionAfter: number;
    changes: string[];
  };
  plans: Plan[];
  executions: Execution[];
  outcomes: OutcomeRecord[];
  outcomeSummary: {
    success: number;
    failure: number;
    successRate: number;
  };
  memory: {
    episodes: number;
    patterns: number;
    avoids: number;
    seededFromHistory: number;
  };
  provider: {
    calls: number;
    failures: number;
    providers: string[];
  };
  notes: string[];
}

export interface RunResult {
  reports: CycleReport[];
  reportPath: string;
  markdownPath: string;
  playbookPath: string;
  memoryPath: string;
  outboxPath: string;
}
