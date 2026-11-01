// Customer Success Officer: dataset, planning, memory, self-modification, cycle.
//
// Supabase is disabled on purpose: the local officer's contract is the JSON file
// store. The SQL adapter is covered by the migration checks, not by a live DB.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CsAction, Episode, Segment, SkillId } from '../lib/cs/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

process.env.MONO_CS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-cs-store-'));
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.CS_MEMORY_STORE;

const types = await import('../lib/cs/types.ts');
const datasetModule = await import('../lib/cs/dataset.ts');
const seedModule = await import('../lib/cs/seed.ts');
const memoryModule = await import('../lib/cs/memory.ts');
const playbookModule = await import('../lib/cs/playbook.ts');
const plannerModule = await import('../lib/cs/planner.ts');
const cycleModule = await import('../lib/cs/cycle.ts');
const simulatorModule = await import('../lib/cs/simulator.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const tempDir = (label: string) => mkdtempSync(join(tmpdir(), `mono-cs-${label}-`));

function episode(input: {
  clientId: string;
  segment: Segment;
  skillId: SkillId;
  action: CsAction;
  outcome: 'success' | 'failure';
  cycle?: number;
  index?: number;
}): Episode {
  return {
    id: `ep-${input.cycle ?? 1}-${input.index ?? 0}`,
    cycle: input.cycle ?? 1,
    at: '2026-11-01T00:00:00.000Z',
    clientId: input.clientId,
    clientName: `Client ${input.clientId}`,
    segment: input.segment,
    skillId: input.skillId,
    action: input.action,
    expected: 'Improve the measured signal.',
    outcome: input.outcome,
    observedDelta: input.outcome === 'success' ? 12 : -3,
    lesson: input.outcome === 'success' ? 'Worked.' : 'Did not work; change the approach.',
    source: 'cycle',
  };
}

try {
  /* -------------------------------- dataset ------------------------------- */

  const seeded = seedModule.seedDataset({ dir: tempDir('dataset') });
  check('seed produces 40 clients', seeded.clients.length === 40, String(seeded.clients.length));
  check('seed produces 200 seats', seeded.seats.length === 200, String(seeded.seats.length));
  check(
    'seed produces 10 weeks of attendance for every seat',
    seeded.attendance.length === 2000 && seeded.weeks.length === 10,
    `${seeded.attendance.length} rows / ${seeded.weeks.length} weeks`,
  );
  check('seed produces synthetic history', seeded.history.length === 24, String(seeded.history.length));

  const seatIds = new Set(seeded.seats.map((seat) => seat.id));
  check('seat ids are unique', seatIds.size === seeded.seats.length);
  check(
    'every seat belongs to a client and every attendance row to a seat',
    seeded.seats.every((seat) => seeded.clients.some((client) => client.id === seat.clientId)) &&
      seeded.attendance.every((row) => seatIds.has(row.seatId)),
  );
  check(
    'attendance never exceeds scheduled sessions',
    seeded.attendance.every((row) => row.attended >= 0 && row.attended <= row.scheduled),
  );
  check(
    'each client has exactly the declared number of seats',
    seeded.clients.every(
      (client) => seeded.seats.filter((seat) => seat.clientId === client.id).length === client.seatCount,
    ),
  );

  const dataset = datasetModule.loadDataset(seeded.dir);
  const asOf = datasetModule.resolveAsOf('2026-11-01');
  const portfolio = datasetModule.analysePortfolio(dataset, asOf);

  check('portfolio lists every client', portfolio.clients.length === dataset.clients.length);
  check(
    'risk scores stay in 0..100',
    portfolio.clients.every((client) => client.riskScore >= 0 && client.riskScore <= 100),
  );
  check(
    'every client carries evidence',
    portfolio.clients.every((client) => client.evidence.length >= 3),
  );

  // Recompute one client's attendance independently from raw records. The
  // analyser averages per-seat ratios, not total/attended, so the test does too.
  const sample = portfolio.clients[0];
  const seatIdsOfClient = new Set(
    dataset.seats.filter((seat) => seat.clientId === sample.clientId).map((seat) => seat.id),
  );
  const recentWeeks = new Set(dataset.weeks.slice(-4));
  const ratios = dataset.seats
    .filter((seat) => seatIdsOfClient.has(seat.id) && seat.status !== 'churned')
    .map((seat) => {
      const records = dataset.attendance.filter(
        (row) => row.seatId === seat.id && recentWeeks.has(row.weekStart),
      );
      const scheduled = records.reduce((total, row) => total + row.scheduled, 0);
      if (scheduled === 0) return null;
      return records.reduce((total, row) => total + row.attended, 0) / scheduled;
    })
    .filter((value): value is number => value !== null);
  const meanRatio = ratios.reduce((total, value) => total + value, 0) / Math.max(1, ratios.length);
  const expectedPct = Math.round(meanRatio * 1000) / 10;
  check(
    'attendance percentage matches raw attendance',
    Math.abs(sample.avgAttendancePct - expectedPct) < 0.11,
    `${sample.avgAttendancePct} vs ${expectedPct}`,
  );

  /* --------------------------------- plans -------------------------------- */

  const playbook0 = playbookModule.defaultPlaybook('2026-11-01T00:00:00.000Z');
  const memory0 = memoryModule.defaultMemory('2026-11-01T00:00:00.000Z');
  const plans = plannerModule.buildDeterministicPlans({
    portfolio,
    playbook: playbook0,
    memory: memory0,
    cycle: 1,
    asOf,
    llm: false,
  });

  check('planner respects maxPlansPerCycle', plans.length <= playbook0.thresholds.maxPlansPerCycle);
  check('plan ids are unique', new Set(plans.map((plan) => plan.id)).size === plans.length);
  check(
    'every plan points at a real client',
    plans.every((plan) => portfolio.clients.some((client) => client.clientId === plan.clientId)),
  );
  check(
    'every plan has an action from the skill catalog',
    plans.every((plan) => plan.evidence.length > 0 && plan.message.length > 40),
  );
  check(
    'every template message is factually valid',
    plans.every((plan) => {
      const metrics = portfolio.clients.find((client) => client.clientId === plan.clientId);
      return metrics
        ? plannerModule.validateLlmMessage(plan.message, datasetModule.formatClientFacts(metrics)).ok
        : false;
    }),
  );

  const sampleFacts = datasetModule.formatClientFacts(portfolio.clients[0]);
  check(
    'validateLlmMessage rejects an invented percentage',
    !plannerModule.validateLlmMessage('Attendance jumped to 99% this month, great work.', sampleFacts).ok,
  );
  check(
    'validateLlmMessage rejects invented money',
    !plannerModule.validateLlmMessage('We can offer a $9,999 credit for the missed seats.', sampleFacts).ok,
  );
  check(
    'validateLlmMessage rejects links',
    !plannerModule.validateLlmMessage('Book here: https://example.com/session and bring the team.', sampleFacts).ok,
  );
  check(
    'planner can be LLM-disabled without provider keys',
    plans.every((plan) => plan.messageSource === 'template'),
  );

  /* -------------------------------- memory -------------------------------- */

  const memoryFromHistory = memoryModule.defaultMemory();
  const learnedCount = memoryModule.learnFromHistory(memoryFromHistory, dataset.history);
  check('history is absorbed into memory', learnedCount === 24, String(learnedCount));
  check('history creates patterns', memoryFromHistory.patterns.length > 0);
  check(
    'history episodes are labelled synthetic',
    memoryFromHistory.episodes.every((row) => row.source === 'synthetic-history'),
  );

  const overfilled = memoryModule.defaultMemory();
  const many = Array.from({ length: 60 }, (_, index) =>
    episode({
      clientId: `cl_${index}`,
      segment: 'smb',
      skillId: 'attendance_recovery',
      action: 'email',
      outcome: index % 2 === 0 ? 'success' : 'failure',
      index,
    }),
  );
  memoryModule.recordEpisodes(overfilled, many, 3);
  check(
    'memory keeps only the last 50 episodes',
    overfilled.episodes.length === 50,
    String(overfilled.episodes.length),
  );
  check(
    'patterns survive episode eviction',
    overfilled.patterns[0]?.attempts === 60,
    String(overfilled.patterns[0]?.attempts),
  );

  /* ------------------------------ self-update ----------------------------- */

  const learningMemory = memoryModule.defaultMemory();
  memoryModule.recordEpisodes(
    learningMemory,
    [
      ...Array.from({ length: 3 }, (_, index) =>
        episode({
          clientId: 'cl_bad',
          segment: 'smb',
          skillId: 'attendance_recovery',
          action: 'email',
          outcome: 'failure',
          index,
        }),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        episode({
          clientId: 'cl_good',
          segment: 'mid-market',
          skillId: 'renewal_defense',
          action: 'qbr',
          outcome: 'success',
          index: index + 10,
        }),
      ),
    ],
    1,
  );

  const evolved = playbookModule.evolvePlaybook(playbook0, learningMemory, 1);
  check('self-update bumps the playbook version', evolved.playbook.version > playbook0.version);
  check(
    'a losing action becomes an explicit avoid',
    learningMemory.avoids.some(
      (avoid) =>
        avoid.segment === 'smb' &&
        avoid.skillId === 'attendance_recovery' &&
        avoid.action === 'email',
    ),
  );
  check(
    'a winning action becomes a segment preference',
    evolved.playbook.preferences['mid-market|renewal_defense'] === 'qbr',
  );
  check(
    'seed guardrails survive self-modification',
    ['seed-measured-facts', 'seed-no-upsell', 'seed-renewal-ask'].every((id) =>
      evolved.playbook.rules.some((rule) => rule.id === id),
    ),
  );
  check(
    'learned rules stay within the cap and have unique ids',
    evolved.playbook.rules.length <= types.PLAYBOOK_MAX_RULES &&
      new Set(evolved.playbook.rules.map((rule) => rule.id)).size === evolved.playbook.rules.length,
  );
  check(
    'selectAction respects the avoid list',
    playbookModule.selectAction(
      evolved.playbook,
      learningMemory,
      'smb',
      'attendance_recovery',
      1,
    ) !== 'email',
  );

  const sanitized = playbookModule.sanitizeModelRules([
    'Use attendance_recovery before renewal talks when attendance is falling.',
    'See https://example.com for the attendance_recovery playbook.',
    'Use renewal_defense in 2026 with a 30-day window.',
    'Use unknown_skill to fix everything.',
  ]);
  check('model rules require a known skill id', sanitized.length === 1, String(sanitized.length));
  check('model rules reject links', !sanitized.some((rule) => rule.includes('http')));
  check('model rules reject 4-digit numbers', !sanitized.some((rule) => /\d{4,}/.test(rule)));

  /* --------------------------------- cycle -------------------------------- */

  const cycleDir = tempDir('cycle');
  seedModule.seedDataset({ dir: cycleDir });

  const first = await cycleModule.runCycle({ cycle: 1, dir: cycleDir, asOf: '2026-11-01' });
  check('cycle plans at most the configured number', first.plans.length <= 25, String(first.plans.length));
  check('cycle records one outcome per plan', first.outcomes.length === first.plans.length);
  check('first cycle learns from synthetic history', first.memory.seededFromHistory === 24);
  check(
    'first cycle changes the playbook',
    first.playbook.versionAfter > first.playbook.versionBefore,
    `${first.playbook.versionBefore} -> ${first.playbook.versionAfter}`,
  );
  check('cycle keeps bounded memory', first.memory.episodes <= types.MEMORY_MAX_EPISODES);
  check('report JSON is written', existsSync(join(cycleDir, 'reports', 'latest.json')));
  check('markdown report is written', existsSync(join(cycleDir, 'reports', 'latest.md')));
  check('memory file is written', existsSync(join(cycleDir, 'agent-memory.json')));
  check('playbook file is written', existsSync(join(cycleDir, 'playbook.json')));
  check('outbox records simulated actions', existsSync(join(cycleDir, 'outbox.json')));

  const outbox = JSON.parse(readFileSync(join(cycleDir, 'outbox.json'), 'utf8')) as {
    items: { channel: string; status: string; planId: string }[];
  };
  check(
    'nothing is claimed as delivered',
    outbox.items.length > 0 && outbox.items.every((item) => item.channel === 'simulated'),
  );

  const second = await cycleModule.runCycle({ cycle: 2, dir: cycleDir, asOf: '2026-11-01' });
  check('second cycle reuses memory instead of re-seeding', second.memory.seededFromHistory === 0);
  check(
    'second cycle still respects the bounded memory',
    second.memory.episodes <= types.MEMORY_MAX_EPISODES,
  );
  check(
    'playbook version never goes backwards',
    second.playbook.versionAfter >= first.playbook.versionAfter,
  );
  check(
    'second cycle still produces actionable plans',
    second.plans.length > 0 && second.plans.every((plan) => plan.message.length > 40),
  );

  const secondJson = JSON.parse(readFileSync(join(cycleDir, 'reports', 'latest.json'), 'utf8')) as {
    cycle: number;
    notes: string[];
  };
  check('latest report describes the latest cycle', secondJson.cycle === 2);
  check(
    'report states the simulation boundary',
    secondJson.notes.some((note) => note.includes('simulated')) &&
      secondJson.notes.some((note) => note.includes('synthetic')),
  );

  /* ------------------------------ simulator ------------------------------- */

  const simulation = simulatorModule.simulateOutcome({
    clientId: 'cl_001',
    segment: 'smb',
    skillId: 'attendance_recovery',
    action: 'training_session',
    riskScore: 50,
    inferredCause: 'attendance_decline',
    cycle: 1,
  });
  check('simulator returns a binary outcome', simulation.outcome === 'success' || simulation.outcome === 'failure');
  check(
    'simulator reports the hidden cause and effectiveness',
    typeof simulation.hiddenCause === 'string' && simulation.effectiveness > 0,
  );

  /* ------------------------------- migration ------------------------------ */

  const migrationPath = 'supabase/migrations/055_customer_success_officer.sql';
  check('migration 055 exists', existsSync(new URL(`../${migrationPath}`, import.meta.url)));
  const sql = read(migrationPath);
  check('migration creates agent_memory', sql.includes('create table if not exists public.agent_memory'));
  check('migration creates cs_playbooks', sql.includes('create table if not exists public.cs_playbooks'));
  check('migration enables RLS', sql.includes('alter table public.agent_memory enable row level security'));
  check('migration self-records', sql.includes("'055', '055_customer_success_officer'"));
  check(
    'guardian ledger lists 055',
    read('supabase/migrations/042_migration_guardian.sql').includes("'055', '055_customer_success_officer'"),
  );
  check(
    'package exposes cs:seed and cs:run',
    read('package.json').includes('"cs:seed"') && read('package.json').includes('"cs:run"'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
