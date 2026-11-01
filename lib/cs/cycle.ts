import { join } from 'node:path';

import { analysePortfolio, loadDataset, resolveAsOf, resolveCsDir } from './dataset';
import { round } from './hash';
import {
  episodesFromOutcomes,
  learnFromHistory,
  loadMemory,
  recordEpisodes,
  saveMemory,
} from './memory';
import {
  applyModelCritique,
  evolvePlaybook,
  learnPlaybookFromHistory,
  loadPlaybook,
  playbookPath,
  savePlaybook,
} from './playbook';
import { critiquePlaybook, planCycle, type ProviderStats } from './planner';
import { simulateOutcome } from './simulator';
import { readJsonFile, writeJsonFile, writeTextFile } from './store';
import {
  CS_AGENT_SLUG,
  MEMORY_MAX_EPISODES,
  type CycleReport,
  type Execution,
  type OutcomeRecord,
  type Plan,
  type RunResult,
} from './types';

/**
 * One officer cycle: learn → plan → execute → observe → rewrite → report.
 *
 * Everything is explicit and inspectable. The cycle writes two JSON files
 * (`agent-memory.json`, `playbook.json`), an outbox of recorded actions and a
 * human report. The next cycle loads the same files, so improvement is not a
 * claim in a prompt — it is a diff between two playbook versions.
 */

export const OUTBOX_FILE = 'outbox.json';
const OUTBOX_MAX = 100;
const REPORT_DIR = 'reports';

export interface CycleOptions {
  cycle: number;
  dir?: string;
  asOf?: string;
  llm?: boolean;
  maxLlmPlans?: number;
}

export interface OfficerOptions {
  cycles?: number;
  dir?: string;
  asOf?: string;
  llm?: boolean;
  maxLlmPlans?: number;
}

function nowIso(): string {
  return new Date().toISOString();
}

/* -------------------------------------------------------------------------- */
/* Execute / observe                                                           */
/* -------------------------------------------------------------------------- */

interface OutboxEntry extends Execution {
  cycle: number;
  recordedAt: string;
}

/**
 * "Execute" is honest about the local boundary: there is no email or telephony
 * provider in this repo, so the action is queued in an outbox for a human (or a
 * future integration) and the report never says it was delivered.
 */
export function executePlans(plans: Plan[], dir?: string): Execution[] {
  const path = join(resolveCsDir(dir), OUTBOX_FILE);
  const existing = readJsonFile<{ items?: OutboxEntry[] }>(path)?.items ?? [];
  const at = nowIso();

  const executions: Execution[] = plans.map((plan) => ({
    planId: plan.id,
    at,
    clientId: plan.clientId,
    action: plan.action,
    channel: 'simulated',
    status: 'queued',
    message: plan.message,
  }));

  const entries: OutboxEntry[] = [
    ...executions.map((execution) => ({ ...execution, cycle: planCycleOf(plans, execution.planId), recordedAt: at })),
    ...existing,
  ].slice(0, OUTBOX_MAX);

  writeJsonFile(path, { updatedAt: at, items: entries });
  return executions;
}

function planCycleOf(plans: Plan[], planId: string): number {
  return plans.find((plan) => plan.id === planId)?.cycle ?? 0;
}

export function observeOutcomes(
  plans: Plan[],
  portfolio: ReturnType<typeof analysePortfolio>,
  cycle: number,
): OutcomeRecord[] {
  const metricsById = new Map(portfolio.clients.map((client) => [client.clientId, client]));

  return plans.flatMap((plan) => {
    const metrics = metricsById.get(plan.clientId);
    if (!metrics) return [];
    const simulation = simulateOutcome({
      clientId: metrics.clientId,
      segment: metrics.segment,
      skillId: plan.skillId,
      action: plan.action,
      riskScore: metrics.riskScore,
      inferredCause: metrics.cause,
      cycle,
    });
    return [
      {
        planId: plan.id,
        clientId: metrics.clientId,
        clientName: metrics.clientName,
        segment: metrics.segment,
        skillId: plan.skillId,
        action: plan.action,
        outcome: simulation.outcome,
        observedDelta: simulation.observedDelta,
        note: simulation.note,
      },
    ];
  });
}

/* -------------------------------------------------------------------------- */
/* Report                                                                      */
/* -------------------------------------------------------------------------- */

function markdownOf(report: CycleReport): string {
  const plans = report.plans
    .slice(0, 10)
    .map(
      (plan, index) =>
        `${index + 1}. **${plan.clientName}** (${plan.segment}, ${plan.health}, risk ${plan.riskScore}/100)\n   - ${plan.skillId} → \`${plan.action}\` (due in ${plan.dueInDays}d, message: ${plan.messageSource})\n   - Why: ${plan.why}\n   - Message: ${plan.message.replace(/\n/g, ' ')}`,
    )
    .join('\n');

  const outcomes = report.outcomes
    .slice(0, 10)
    .map(
      (outcome) =>
        `- ${outcome.clientName}: ${outcome.action} → **${outcome.outcome}** (${outcome.observedDelta >= 0 ? '+' : ''}${outcome.observedDelta})`,
    )
    .join('\n');

  return `# Customer Success Officer — cycle ${report.cycle}

As of ${report.asOf}. Generated ${report.generatedAt}.

## Portfolio

- Clients: ${report.portfolio.totalClients}; seats: ${report.portfolio.totalSeats}
- MRR: $${report.portfolio.mrrUsd}/month; at-risk MRR: $${report.portfolio.atRiskMrrUsd}
- Health: ${Object.entries(report.portfolio.byHealth)
    .map(([band, count]) => `${band} ${count}`)
    .join(', ')}

## Playbook

- Version ${report.playbook.versionBefore} → ${report.playbook.versionAfter}
${report.playbook.changes.length > 0 ? report.playbook.changes.map((change) => `- ${change}`).join('\n') : '- No change this cycle.'}

## Today's plans (${report.plans.length})

${plans || '_No client crossed the planning threshold._'}

## Outcomes this cycle

- Success ${report.outcomeSummary.success}, failure ${report.outcomeSummary.failure} (rate ${report.outcomeSummary.successRate}%)
${outcomes || '_No executions._'}

## Memory

- Episodes kept: ${report.memory.episodes}/${MEMORY_MAX_EPISODES} (bounded)
- Patterns: ${report.memory.patterns}; active avoids: ${report.memory.avoids}
- Seeded from synthetic history this run: ${report.memory.seededFromHistory}
- Model calls: ${report.provider.calls} (failures ${report.provider.failures}; providers: ${
    report.provider.providers.join(', ') || 'none'
  })

## Honest limitations

${report.notes.map((note) => `- ${note}`).join('\n')}
`;
}

function buildReport(input: {
  cycle: number;
  asOf: Date;
  portfolio: ReturnType<typeof analysePortfolio>;
  playbookBefore: number;
  playbookAfter: number;
  changes: string[];
  plans: Plan[];
  executions: Execution[];
  outcomes: OutcomeRecord[];
  memory: { episodes: number; patterns: number; avoids: number; seededFromHistory: number };
  provider: ProviderStats;
}): CycleReport {
  const success = input.outcomes.filter((outcome) => outcome.outcome === 'success').length;
  const failure = input.outcomes.length - success;
  const notes = [
    'Actions are recorded as `simulated` in outbox.json: this repository has no email or telephony provider, so nothing was delivered.',
    'Outcomes come from `lib/cs/simulator.ts` (synthetic, deterministic). They are not a production follow-up feed and the delta is not causal proof.',
    'Risk scores are heuristics over the mock dataset, not a revenue forecast.',
  ];
  if (input.provider.failures > 0) {
    notes.push(
      `${input.provider.failures} model call(s) failed; deterministic template messages were kept for those plans.`,
    );
  }
  if (input.outcomes.some((outcome) => outcome.outcome === 'failure')) {
    notes.push(
      'Failed attempts are remembered in agent-memory.json and become explicit avoids; the same action is not retried blindly for that segment.',
    );
  }

  return {
    agent: CS_AGENT_SLUG,
    cycle: input.cycle,
    generatedAt: nowIso(),
    asOf: input.asOf.toISOString().slice(0, 10),
    portfolio: {
      totalClients: input.portfolio.totalClients,
      totalSeats: input.portfolio.totalSeats,
      mrrUsd: input.portfolio.mrrUsd,
      atRiskMrrUsd: input.portfolio.atRiskMrrUsd,
      byHealth: input.portfolio.byHealth,
    },
    playbook: {
      versionBefore: input.playbookBefore,
      versionAfter: input.playbookAfter,
      changes: input.changes,
    },
    plans: input.plans,
    executions: input.executions,
    outcomes: input.outcomes,
    outcomeSummary: {
      success,
      failure,
      successRate: input.outcomes.length > 0 ? round((success / input.outcomes.length) * 100, 1) : 0,
    },
    memory: input.memory,
    provider: input.provider,
    notes,
  };
}

function writeReport(report: CycleReport, dir?: string): { json: string; markdown: string } {
  const root = join(resolveCsDir(dir), REPORT_DIR);
  const json = join(root, 'latest.json');
  const markdown = join(root, 'latest.md');
  writeJsonFile(json, report);
  writeTextFile(markdown, markdownOf(report));
  writeJsonFile(join(root, `cycle-${report.cycle}.json`), report);
  writeTextFile(join(root, `cycle-${report.cycle}.md`), markdownOf(report));
  return { json, markdown };
}

/* -------------------------------------------------------------------------- */
/* Cycle                                                                       */
/* -------------------------------------------------------------------------- */

export async function runCycle(options: CycleOptions): Promise<CycleReport> {
  const asOf = resolveAsOf(options.asOf);
  const dataset = loadDataset(options.dir);
  const portfolio = analysePortfolio(dataset, asOf);

  let memory = await loadMemory(options.dir);
  let playbook = await loadPlaybook(options.dir);
  const versionAtLoad = playbook.version;
  const changes: string[] = [];

  // 1. Learn from the synthetic history once. Re-running a cycle must not
  //    duplicate those episodes, so the check is on memory content, not a flag.
  let seeded = 0;
  if (memory.episodes.length === 0 && memory.patterns.length === 0 && dataset.history.length > 0) {
    seeded = learnFromHistory(memory, dataset.history);
  }

  if (
    !playbook.historyLearnedAt &&
    memory.episodes.some((episode) => episode.source === 'synthetic-history')
  ) {
    const learned = learnPlaybookFromHistory(playbook, memory);
    playbook = learned.playbook;
    changes.push(...learned.changes.map((change) => `History: ${change}`));
  }

  // 2. Plan.
  const provider: ProviderStats = { calls: 0, failures: 0, providers: [] };
  const { plans } = await planCycle({
    portfolio,
    playbook,
    memory,
    cycle: options.cycle,
    asOf,
    llm: options.llm === true,
    maxLlmPlans: options.maxLlmPlans ?? 4,
    provider,
  });

  // 3. Execute (recorded, not delivered) and observe the synthetic outcome.
  const executions = executePlans(plans, options.dir);
  const outcomes = observeOutcomes(plans, portfolio, options.cycle);
  memory = recordEpisodes(
    memory,
    episodesFromOutcomes(outcomes, plans, options.cycle),
    options.cycle,
  );

  // 4. Rewrite the playbook from what the memory now knows.
  const evolved = evolvePlaybook(playbook, memory, options.cycle);
  playbook = evolved.playbook;
  changes.push(...evolved.changes);

  // 5. Optional model critique: text-only, validated, never authoritative.
  if (options.llm === true) {
    const critique = await critiquePlaybook({ playbook, memory, cycle: options.cycle, provider });
    if (critique) {
      const applied = applyModelCritique(playbook, critique, options.cycle);
      playbook = applied.playbook;
      changes.push(...applied.changes);
    }
  }

  await saveMemory(memory, options.dir);
  await savePlaybook(playbook, options.dir);

  const report = buildReport({
    cycle: options.cycle,
    asOf,
    portfolio,
    playbookBefore: versionAtLoad,
    playbookAfter: playbook.version,
    changes,
    plans,
    executions,
    outcomes,
    memory: {
      episodes: memory.episodes.length,
      patterns: memory.patterns.length,
      avoids: memory.avoids.length,
      seededFromHistory: seeded,
    },
    provider,
  });

  writeReport(report, options.dir);
  return report;
}

/** Run N consecutive cycles against the same state; returns the last report. */
export async function runCycles(options: OfficerOptions = {}): Promise<RunResult> {
  const cycles = Math.max(1, Math.min(10, options.cycles ?? 1));
  const reports: CycleReport[] = [];

  for (let index = 0; index < cycles; index += 1) {
    reports.push(
      await runCycle({
        cycle: index + 1,
        dir: options.dir,
        asOf: options.asOf,
        llm: options.llm,
        maxLlmPlans: options.maxLlmPlans,
      }),
    );
  }

  const root = resolveCsDir(options.dir);
  const existingRuns = readJsonFile<{ runs?: unknown[] }>(join(root, 'runs.json'))?.runs ?? [];
  // Summaries, not full reports: ten full reports with plans and messages would
  // be a megabyte of duplicated state. `reports/latest.json` has the detail.
  const summaries = reports.map((report) => ({
    cycle: report.cycle,
    generatedAt: report.generatedAt,
    asOf: report.asOf,
    plans: report.plans.length,
    success: report.outcomeSummary.success,
    failure: report.outcomeSummary.failure,
    successRate: report.outcomeSummary.successRate,
    playbook: report.playbook,
    memory: report.memory,
    provider: report.provider,
  }));
  writeJsonFile(join(root, 'runs.json'), {
    updatedAt: nowIso(),
    runs: [...summaries, ...existingRuns].slice(0, 10),
  });

  return {
    reports,
    reportPath: join(root, REPORT_DIR, 'latest.json'),
    markdownPath: join(root, REPORT_DIR, 'latest.md'),
    playbookPath: playbookPath(options.dir),
    memoryPath: join(root, 'agent-memory.json'),
    outboxPath: join(root, OUTBOX_FILE),
  };
}

/** Small helper for the CLI summary. */
export function runSummary(report: CycleReport): string {
  return [
    `cycle ${report.cycle}: ${report.plans.length} plans, ${report.outcomeSummary.success}/${report.outcomes.length} wins (${report.outcomeSummary.successRate}%), playbook v${report.playbook.versionBefore} -> v${report.playbook.versionAfter}, memory ${report.memory.episodes} episodes / ${report.memory.patterns} patterns / ${report.memory.avoids} avoids`,
  ].join('\n');
}
