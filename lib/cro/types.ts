/**
 * Chief Revenue Officer — shared contracts.
 *
 * The CRO has two layers so the banner never depends on a model being awake:
 *   • `CroInput` is a deterministic fact sheet gathered from the admin stores.
 *   • `deriveCroAlert` turns it into a status, three blockers and one exact
 *     next action. The agent then explains that alert in Markdown and returns
 *     the same JSON contract, which the banner may display if it is fresh.
 *
 * The type module is isomorphic: the client banner imports it, so nothing here
 * may touch `fs`, Supabase or `next/server`.
 */

export const CRO_STATUSES = ['green', 'yellow', 'red'] as const;
export type CroStatus = (typeof CRO_STATUSES)[number];

/** Admin tabs the CRO may send the operator to. */
export const CRO_TABS = ['overview', 'clients', 'payments', 'leads', 'actions', 'analytics'] as const;
export type CroTab = (typeof CRO_TABS)[number];

export interface CroInput {
  generatedAt: string;
  mrrUsd: number;
  mrrTargetUsd: number;
  paidClients: number;
  paidTarget: number;
  /** New leads in the last 7 and the 7 days before that. */
  leads7: number;
  leadsPrev7: number;
  leads30: number;
  /** Pending action-queue drafts older than 24 hours. */
  staleDrafts: number;
  oldestDraftHours: number;
  staleDraftAgents: string[];
  pendingDrafts: number;
  /** Accounts whose paid term has already ended. */
  expiredAccounts: number;
  /** Accounts whose paid term ends within 7 days. */
  expiringAccounts: number;
  /** Crypto invoices with status `underpaid`: money arrived, but not all of it. */
  underpaidIntents: number;
  underpaidUsd: number;
  /** Open intents older than 30 minutes: payment started and abandoned. */
  openStuckIntents: number;
  openStuckUsd: number;
  waitingNow: number;
  llmRequests30: number;
  totalTokens30: number;
  /** null when no per-1K-token price is configured — never guessed. */
  estimatedCostUsd: number | null;
  storageMode: 'supabase' | 'file';
  /** Non-fatal read failures and honesty notes from the fetcher. */
  warnings: string[];
}

export interface CroBlocker {
  id: string;
  severity: 'critical' | 'warning';
  title: string;
  evidence: string;
  moneyAtRiskUsd: number | null;
  action: string;
  actionTab: CroTab;
}

export interface CroAlert {
  status: CroStatus;
  primaryAction: string;
  actionTab: CroTab;
  summary: string;
  blockers: CroBlocker[];
  dataGaps: string[];
  source: 'rules' | 'agent';
  /** When the latest valid CRO agent run was generated; null for rules-only. */
  runAt: string | null;
  generatedAt: string;
}

/** JSON contract the agent must return inside its Markdown. */
export interface CroAgentPlan {
  status: CroStatus;
  primaryAction: string;
  actionTab: CroTab | null;
  blockers: string[];
}
