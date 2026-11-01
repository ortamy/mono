import { extractCroJson, REVENUE_GUARDIAN_SLUG } from '@/lib/agents/cro';
import { listAgentRuns, listAgents } from '@/lib/agents/store';

import type { CroAgentPlan, CroAlert, CroBlocker, CroStatus } from './types';

/**
 * Bridge between the deterministic alert and the last CRO agent run.
 *
 * The banner should show the agent's plan when it is fresh, because that is the
 * thing the operator asked for. It must not let a stale or malformed run erase
 * a real blocker, so the merge only allows the agent to *raise* severity:
 * a model cannot turn a red revenue leak green. If the run is older than 48
 * hours or the JSON is invalid, the rules win and `source` stays `rules`.
 */

const MAX_RUN_AGE_HOURS = 48;

export interface LatestCroRun {
  plan: CroAgentPlan;
  runAt: string;
  runId: string;
}

const STATUS_RANK: Record<CroStatus, number> = { green: 0, yellow: 1, red: 2 };

export async function latestCroRun(now = Date.now()): Promise<LatestCroRun | null> {
  let agentId: string | null = null;
  try {
    const agents = await listAgents();
    agentId = agents.find((agent) => agent.slug === REVENUE_GUARDIAN_SLUG)?.id ?? null;
  } catch (error) {
    console.warn(
      '[cro/agent-run] agents read failed:',
      error instanceof Error ? error.message.slice(0, 160) : error,
    );
    return null;
  }
  if (!agentId) return null;

  let runs;
  try {
    runs = await listAgentRuns({ agentId, limit: 5 });
  } catch (error) {
    console.warn(
      '[cro/agent-run] runs read failed:',
      error instanceof Error ? error.message.slice(0, 160) : error,
    );
    return null;
  }

  for (const run of runs) {
    if (run.status !== 'success' || !run.outputText.trim()) continue;
    const created = Date.parse(run.createdAt);
    if (!Number.isFinite(created)) continue;
    const ageHours = (now - created) / (60 * 60 * 1000);
    if (ageHours > MAX_RUN_AGE_HOURS) continue;

    const plan = extractCroJson(run.outputText);
    if (!plan) continue;
    return { plan, runAt: run.createdAt, runId: run.id };
  }

  return null;
}

export function mergeCroAlert(base: CroAlert, latest: LatestCroRun | null): CroAlert {
  if (!latest) return base;

  const plan = latest.plan;
  const escalate = STATUS_RANK[plan.status] > STATUS_RANK[base.status];
  const usePlan = escalate || plan.status === base.status;
  if (!usePlan) return base;

  const blockers: CroBlocker[] =
    plan.blockers.length > 0
      ? plan.blockers.slice(0, 3).map((title, index) => ({
          id: `agent-${index + 1}`,
          severity: plan.status === 'red' ? 'critical' : 'warning',
          title,
          evidence: `Из последнего запуска CRO (${latest.runAt.slice(0, 16).replace('T', ' ')}).`,
          moneyAtRiskUsd: null,
          action: plan.primaryAction,
          actionTab: plan.actionTab ?? base.actionTab,
        }))
      : base.blockers;

  return {
    ...base,
    status: plan.status,
    primaryAction: plan.primaryAction,
    actionTab: plan.actionTab ?? base.actionTab,
    summary: escalate
      ? `CRO повысил риск: ${plan.primaryAction}`
      : base.summary,
    blockers,
    source: 'agent',
    runAt: latest.runAt,
  };
}
