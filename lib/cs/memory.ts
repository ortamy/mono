import { join } from 'node:path';

import { isSupabaseReady, serviceClient } from '../store/supabase';
import { resolveCsDir } from './dataset';
import { readJsonFile, writeJsonFile } from './store';
import {
  CS_AGENT_SLUG,
  CS_STATE_VERSION,
  MEMORY_MAX_AVOIDS,
  MEMORY_MAX_EPISODES,
  memorySchema,
  type Avoid,
  type CsMemory,
  type Episode,
  type HistoryOutcome,
  type OutcomeRecord,
  type Segment,
  type SkillId,
  type SkillPattern,
} from './types';
import type { CsAction } from './types';

/**
 * Bounded, explicit memory.
 *
 * Two layers, on purpose:
 *   • `episodes` — the last 50 concrete attempts, capped. This is what the
 *     officer reads before planning ("we tried email twice on this segment and
 *     it did not work").
 *   • `patterns` — cumulative counts per segment × skill × action. They survive
 *     episode eviction so learning does not reset every 50 actions.
 *
 * The file is the source of truth for the local officer. `agent_memory` (SQL
 * migration 055) is the server adapter, enabled explicitly with
 * `CS_MEMORY_STORE=supabase`; if the table is missing we fall back to the file
 * instead of crashing the cycle.
 */

export const MEMORY_FILE = 'agent-memory.json';

export function defaultMemory(now = new Date().toISOString()): CsMemory {
  return {
    version: CS_STATE_VERSION,
    agent: CS_AGENT_SLUG,
    cycle: 0,
    updatedAt: now,
    episodes: [],
    patterns: [],
    avoids: [],
  };
}

export function memoryPath(dir?: string): string {
  return join(resolveCsDir(dir), MEMORY_FILE);
}

export async function loadMemory(dir?: string): Promise<CsMemory> {
  const supabase = await loadMemoryFromSupabase();
  if (supabase) return supabase;

  const raw = readJsonFile<unknown>(memoryPath(dir));
  if (!raw) return defaultMemory();
  const parsed = memorySchema.safeParse(raw);
  if (!parsed.success) {
    console.warn('[cs/memory] state is invalid, starting from empty memory:', parsed.error.message);
    return defaultMemory();
  }
  return parsed.data;
}

export async function saveMemory(memory: CsMemory, dir?: string): Promise<void> {
  writeJsonFile(memoryPath(dir), memory);
  await saveMemoryToSupabase(memory);
}

/* -------------------------------------------------------------------------- */
/* Episode and pattern bookkeeping                                             */
/* -------------------------------------------------------------------------- */

export function patternKey(segment: Segment, skillId: SkillId, action: CsAction): string {
  return `${segment}|${skillId}|${action}`;
}

function bumpPattern(memory: CsMemory, episode: Episode): void {
  const key = patternKey(episode.segment, episode.skillId, episode.action);
  const existing = memory.patterns.find((pattern) => pattern.key === key);
  if (existing) {
    existing.attempts += 1;
    if (episode.outcome === 'success') existing.successes += 1;
    existing.lastCycle = Math.max(existing.lastCycle, episode.cycle);
    return;
  }
  memory.patterns.push({
    key,
    segment: episode.segment,
    skillId: episode.skillId,
    action: episode.action,
    attempts: 1,
    successes: episode.outcome === 'success' ? 1 : 0,
    lastCycle: episode.cycle,
  });
}

/**
 * Append episodes, newest first, and update cumulative patterns.
 *
 * `MEMORY_MAX_EPISODES` is enforced here rather than at read time: the bound is
 * part of the memory contract, not a display concern.
 */
export function recordEpisodes(memory: CsMemory, episodes: Episode[], cycle: number): CsMemory {
  for (const episode of episodes) bumpPattern(memory, episode);
  memory.episodes = [...episodes.slice().reverse(), ...memory.episodes].slice(0, MEMORY_MAX_EPISODES);
  memory.cycle = Math.max(memory.cycle, cycle);
  memory.updatedAt = new Date().toISOString();
  return memory;
}

export function episodesFromOutcomes(
  outcomes: OutcomeRecord[],
  plans: { id: string; message: string; why: string }[],
  cycle: number,
  at = new Date().toISOString(),
): Episode[] {
  return outcomes.map((outcome, index) => {
    const plan = plans.find((row) => row.id === outcome.planId);
    return {
      id: `ep-${cycle}-${index + 1}-${outcome.planId.slice(-6)}`,
      cycle,
      at,
      clientId: outcome.clientId,
      clientName: outcome.clientName,
      segment: outcome.segment,
      skillId: outcome.skillId,
      action: outcome.action,
      expected: (plan?.why ?? '').slice(0, 400) || 'No stated expectation',
      outcome: outcome.outcome,
      observedDelta: outcome.observedDelta,
      lesson:
        outcome.outcome === 'success'
          ? `${outcome.action} worked for ${outcome.segment} ${outcome.skillId} (+${outcome.observedDelta}).`
          : `${outcome.action} failed for ${outcome.segment} ${outcome.skillId} (${outcome.observedDelta}); change the approach before retrying.`,
      source: 'cycle',
    };
  });
}

/**
 * Turn the synthetic history file into the officer's first memories.
 *
 * These are explicitly labelled `synthetic-history`: the officer did not run
 * those interventions, the mock dataset did. The distinction matters when a
 * later report claims "learned from 24 past attempts".
 */
export function learnFromHistory(memory: CsMemory, history: HistoryOutcome[]): number {
  if (history.length === 0) return 0;
  const episodes: Episode[] = history.map((record, index) => ({
    id: `hist-${index + 1}-${record.id}`,
    cycle: 0,
    at: record.at,
    clientId: record.clientId,
    clientName: record.clientName,
    segment: record.segment,
    skillId: record.skillId,
    action: record.action,
    expected: record.lesson,
    outcome: record.outcome,
    observedDelta: record.observedDelta,
    lesson: record.lesson,
    source: 'synthetic-history',
  }));
  recordEpisodes(memory, episodes, 0);
  memory.updatedAt = new Date().toISOString();
  return episodes.length;
}

/* -------------------------------------------------------------------------- */
/* Queries used by the planner and the playbook updater                        */
/* -------------------------------------------------------------------------- */

export interface Stats {
  attempts: number;
  successes: number;
  rate: number;
}

function statsOf(patterns: SkillPattern[]): Stats {
  const attempts = patterns.reduce((total, pattern) => total + pattern.attempts, 0);
  const successes = patterns.reduce((total, pattern) => total + pattern.successes, 0);
  // Laplace smoothing: 0 attempts is 0.5, one win is 0.67, one loss is 0.33.
  return { attempts, successes, rate: (successes + 1) / (attempts + 2) };
}

export function actionStats(
  memory: CsMemory,
  segment: Segment,
  skillId: SkillId,
  action: CsAction,
): Stats {
  const pattern = memory.patterns.find(
    (row) => row.segment === segment && row.skillId === skillId && row.action === action,
  );
  return statsOf(pattern ? [pattern] : []);
}

export function skillStats(memory: CsMemory, skillId: SkillId, segment?: Segment): Stats {
  return statsOf(
    memory.patterns.filter(
      (pattern) => pattern.skillId === skillId && (!segment || pattern.segment === segment),
    ),
  );
}

export function activeAvoid(
  memory: CsMemory,
  segment: Segment,
  skillId: SkillId,
  action: CsAction,
  cycle: number,
): Avoid | undefined {
  return memory.avoids.find(
    (avoid) =>
      avoid.segment === segment &&
      avoid.skillId === skillId &&
      avoid.action === action &&
      avoid.untilCycle >= cycle,
  );
}

export function addAvoid(memory: CsMemory, avoid: Avoid): boolean {
  const existing = memory.avoids.find(
    (row) =>
      row.segment === avoid.segment &&
      row.skillId === avoid.skillId &&
      row.action === avoid.action,
  );
  if (existing) {
    // Still losing: keep the block alive instead of letting a stale `untilCycle`
    // send the officer back to the same failed action.
    existing.untilCycle = Math.max(existing.untilCycle, avoid.untilCycle);
    existing.reason = avoid.reason;
    existing.addedAt = avoid.addedAt;
    return false;
  }
  memory.avoids.push(avoid);
  // Keep the newest avoids when the list is full: the old ones have expired.
  memory.avoids = memory.avoids.slice(-MEMORY_MAX_AVOIDS);
  return true;
}

export function pruneAvoids(memory: CsMemory, cycle: number): number {
  const before = memory.avoids.length;
  memory.avoids = memory.avoids.filter((avoid) => avoid.untilCycle >= cycle);
  return before - memory.avoids.length;
}

/** Compact context for the planner prompt: recent attempts plus active avoids. */
export function memoryDigest(memory: CsMemory, cycle: number, limit = 8): string {
  const recent = memory.episodes
    .slice(0, limit)
    .map(
      (episode) =>
        `- [cycle ${episode.cycle}] ${episode.segment} ${episode.skillId} via ${episode.action}: ${episode.outcome} (${episode.observedDelta >= 0 ? '+' : ''}${episode.observedDelta}) — ${episode.lesson}`,
    );
  const avoids = memory.avoids
    .filter((avoid) => avoid.untilCycle >= cycle)
    .map(
      (avoid) =>
        `- DO NOT use ${avoid.action} for ${avoid.segment} ${avoid.skillId} until cycle ${avoid.untilCycle}: ${avoid.reason}`,
    );

  return [
    recent.length > 0 ? `Recent attempts:\n${recent.join('\n')}` : 'Recent attempts: none yet.',
    avoids.length > 0 ? `Active avoids:\n${avoids.join('\n')}` : 'Active avoids: none.',
  ].join('\n\n');
}

/* -------------------------------------------------------------------------- */
/* Server adapter: public.agent_memory (migration 055)                         */
/* -------------------------------------------------------------------------- */

function supabaseMode(): boolean {
  return process.env.CS_MEMORY_STORE === 'supabase';
}

async function loadMemoryFromSupabase(): Promise<CsMemory | null> {
  if (!supabaseMode()) return null;
  if (!(await isSupabaseReady())) return null;
  const client = serviceClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('agent_memory')
      .select('payload')
      .eq('agent_slug', CS_AGENT_SLUG)
      .eq('kind', 'state')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const parsed = memorySchema.safeParse((data as { payload: unknown }).payload);
    if (!parsed.success) return null;
    return parsed.data;
  } catch (error) {
    console.warn(
      '[cs/memory] agent_memory read failed, using the file store — apply 055_customer_success_officer.sql:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  }
}

async function saveMemoryToSupabase(memory: CsMemory): Promise<void> {
  if (!supabaseMode()) return;
  if (!(await isSupabaseReady())) return;
  const client = serviceClient();
  if (!client) return;
  try {
    const { error } = await client.from('agent_memory').insert({
      agent_slug: CS_AGENT_SLUG,
      cycle: memory.cycle,
      kind: 'state',
      scope: 'global',
      scope_key: null,
      payload: memory,
    });
    if (error) throw new Error(error.message);
  } catch (error) {
    console.warn(
      '[cs/memory] agent_memory write failed, keeping the file store:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}
