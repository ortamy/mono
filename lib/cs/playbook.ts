import { join } from 'node:path';

import { isSupabaseReady, serviceClient } from '../store/supabase';
import { resolveCsDir } from './dataset';
import { clamp, fnv1a, round } from './hash';
import { actionStats, addAvoid, pruneAvoids, skillStats, type Stats } from './memory';
import { readJsonFile, writeJsonFile } from './store';
import { SKILLS, SKILL_BY_ID, isAction, isSkillId } from './skills';
import {
  CS_AGENT_SLUG,
  MEMORY_MAX_NOTES,
  PLAYBOOK_MAX_CHANGELOG,
  PLAYBOOK_MAX_RULES,
  SEGMENTS,
  playbookSchema,
  type Avoid,
  type CsAction,
  type CsMemory,
  type CsPlaybook,
  type PlaybookRule,
  type Segment,
  type SkillId,
} from './types';

/**
 * The officer's playbook — the thing it is allowed to rewrite.
 *
 * Safety model:
 *   • The *shape* is validated by zod after every load (a corrupt file resets to
 *     defaults instead of granting the agent new powers).
 *   • The *mutable facts* are weights (0.2–1.5), enablement, a preferred action
 *     per skill, learned rules (max 12), preferences and avoids.
 *   • Only `evolvePlaybook` (deterministic) changes weights and avoids. A model
 *     can contribute a rule as text, capped at confidence 0.4, after passing
 *     `sanitizeModelRules`; it cannot set weights or enable a skill.
 *
 * This is what "actively modifies itself" means here: bounded, auditable,
 * reversible edits driven by observed outcomes — not a free-form prompt rewrite.
 */

export const PLAYBOOK_FILE = 'playbook.json';

export function playbookPath(dir?: string): string {
  return join(resolveCsDir(dir), PLAYBOOK_FILE);
}

function seedRules(now: string): PlaybookRule[] {
  return [
    {
      id: 'seed-measured-facts',
      text: 'Cite measured attendance, idle-seat and invoice facts in every message; never invent a metric.',
      source: 'seed',
      confidence: 1,
      evidence: 0,
      addedAt: now,
    },
    {
      id: 'seed-no-upsell',
      text: 'Never upsell while an invoice is overdue or idle seats remain; fix the leak first.',
      source: 'seed',
      confidence: 1,
      evidence: 0,
      addedAt: now,
    },
    {
      id: 'seed-renewal-ask',
      text: 'Inside 45 days of renewal, ask for the renewal explicitly instead of waiting for a silent churn.',
      source: 'seed',
      confidence: 1,
      evidence: 0,
      addedAt: now,
    },
  ];
}

export function defaultPlaybook(now = new Date().toISOString()): CsPlaybook {
  return {
    version: 1,
    agent: CS_AGENT_SLUG,
    updatedAt: now,
    historyLearnedAt: null,
    skills: SKILLS.map((skill) => ({
      id: skill.id,
      enabled: true,
      weight: skill.defaultWeight,
      preferredAction: skill.preferredAction,
      strategy: skill.strategy,
      guardrails: skill.guardrails,
    })),
    rules: seedRules(now),
    preferences: {},
    thresholds: {
      attendanceDropPp: 12,
      idleDays: 21,
      renewalWindowDays: 45,
      maxPlansPerCycle: 25,
    },
    notes: [],
    changelog: [
      {
        version: 1,
        at: now,
        change: 'Initial playbook seeded from the customer-success blueprint.',
      },
    ],
  };
}

/**
 * Coerce any stored playbook into the current catalog.
 *
 * Hand-edited or future-version files are common enough that a hard crash would
 * stop every cycle. Unknown skills are dropped, missing ones restored, weights
 * clamped and preferences filtered, so the officer always starts from a legal
 * playbook.
 */
export function normalizePlaybook(raw: unknown, now = new Date().toISOString()): CsPlaybook {
  const parsed = playbookSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn('[cs/playbook] invalid playbook, using defaults:', parsed.error.message);
    return defaultPlaybook(now);
  }

  const playbook = parsed.data;
  const byId = new Map(playbook.skills.map((skill) => [skill.id, skill]));

  playbook.skills = SKILLS.map((definition) => {
    const stored = byId.get(definition.id);
    return {
      id: definition.id,
      enabled: stored?.enabled ?? true,
      weight: round(clamp(stored?.weight ?? definition.defaultWeight, 0.2, 1.5), 2),
      preferredAction: stored?.preferredAction ?? definition.preferredAction,
      strategy: stored?.strategy?.trim() || definition.strategy,
      guardrails: (stored?.guardrails ?? definition.guardrails).slice(0, 5),
    };
  });

  const validPreferences: Record<string, CsAction> = {};
  for (const [key, action] of Object.entries(playbook.preferences)) {
    const [segment, skillId] = key.split('|');
    if (!SEGMENTS.includes(segment as Segment)) continue;
    if (!isSkillId(skillId) || !isAction(action)) continue;
    validPreferences[key] = action;
  }
  playbook.preferences = validPreferences;
  playbook.rules = playbook.rules.slice(-PLAYBOOK_MAX_RULES);
  playbook.notes = playbook.notes.slice(-MEMORY_MAX_NOTES);
  playbook.changelog = playbook.changelog.slice(-PLAYBOOK_MAX_CHANGELOG);
  playbook.thresholds = {
    attendanceDropPp: Math.round(clamp(playbook.thresholds.attendanceDropPp, 1, 60)),
    idleDays: Math.round(clamp(playbook.thresholds.idleDays, 7, 120)),
    renewalWindowDays: Math.round(clamp(playbook.thresholds.renewalWindowDays, 7, 120)),
    maxPlansPerCycle: Math.round(clamp(playbook.thresholds.maxPlansPerCycle, 1, 60)),
  };
  return playbook;
}

export async function loadPlaybook(dir?: string): Promise<CsPlaybook> {
  const fromDb = await loadPlaybookFromSupabase();
  if (fromDb) return fromDb;

  const raw = readJsonFile<unknown>(playbookPath(dir));
  if (!raw) return defaultPlaybook();
  return normalizePlaybook(raw);
}

export async function savePlaybook(playbook: CsPlaybook, dir?: string): Promise<void> {
  playbook.updatedAt = new Date().toISOString();
  writeJsonFile(playbookPath(dir), playbook);
  await savePlaybookToSupabase(playbook);
}

/* -------------------------------------------------------------------------- */
/* Planned action selection                                                    */
/* -------------------------------------------------------------------------- */

export function preferenceKey(segment: Segment, skillId: SkillId): string {
  return `${segment}|${skillId}`;
}

/**
 * Choose the next action for a client.
 *
 * Order of evidence: an explicit learned preference beats a memory-derived rate,
 * which beats the blueprint's preferred action. Active avoids are hard blocks.
 * The playbook weight only breaks near-ties — it never overrides "this failed
 * twice for this segment".
 */
export function selectAction(
  playbook: CsPlaybook,
  memory: CsMemory,
  segment: Segment,
  skillId: SkillId,
  cycle: number,
): CsAction {
  const definition = SKILL_BY_ID.get(skillId);
  if (!definition) throw new Error(`Unknown skill: ${skillId}`);
  const skill = playbook.skills.find((row) => row.id === skillId);

  const candidates = definition.actions.filter(
    (action) =>
      !memory.avoids.some(
        (avoid) =>
          avoid.segment === segment &&
          avoid.skillId === skillId &&
          avoid.action === action &&
          avoid.untilCycle >= cycle,
      ),
  );
  const options = candidates.length > 0 ? candidates : definition.actions;
  const preferred = playbook.preferences[preferenceKey(segment, skillId)];

  /**
   * A disabled skill means "every action on record lost". The officer still has
   * to do something for the client, so it explores the least-tried action
   * instead of repeating a proven loser. This is the only behavior `enabled`
   * controls: a hard block would silently drop at-risk clients from the plan.
   */
  if (skill && !skill.enabled) {
    const exploration = options
      .map((action) => ({ action, stats: actionStats(memory, segment, skillId, action) }))
      .sort((left, right) => left.stats.attempts - right.stats.attempts);
    return exploration[0].action;
  }

  const scored = options.map((action) => {
    const stats = actionStats(memory, segment, skillId, action);
    let score = stats.rate;
    if (action === preferred) score += 0.12;
    if (action === skill?.preferredAction) score += 0.05;
    if (action === definition.preferredAction) score += 0.03;
    return { action, score };
  });

  scored.sort((left, right) => right.score - left.score);
  return scored[0].action;
}

/* -------------------------------------------------------------------------- */
/* Self-update                                                                 */
/* -------------------------------------------------------------------------- */

function normalizeRuleText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function hasRule(playbook: CsPlaybook, text: string): boolean {
  const needle = normalizeRuleText(text);
  return playbook.rules.some((rule) => normalizeRuleText(rule.text) === needle);
}

/**
 * A learned rule's counts change every cycle, so exact-text dedupe is not
 * enough: "(1/3)" and "(2/6)" would both be kept. The semantic key is the
 * segment + skill + action + direction, which is what the operator actually
 * cares about.
 */
function hasSemanticRule(
  playbook: CsPlaybook,
  kind: 'avoid' | 'prefer' | 'reliability',
  segment: string,
  skillId: string,
  action?: string,
): boolean {
  return playbook.rules.some((rule) => {
    if (kind === 'reliability') {
      return rule.text.startsWith(`${skillId} is a reliable play`);
    }
    if (kind === 'avoid') {
      return rule.text.startsWith(`For ${segment}, do not use ${action} on ${skillId} `);
    }
    return rule.text.startsWith(`For ${segment} ${skillId}, ${action} works`);
  });
}

/**
 * Add a rule without ever growing past the cap or deleting guardrails.
 *
 * Seed rules are immutable. When the cap is reached, the oldest learned/LLM rule
 * is replaced; if there is nothing replaceable, the new rule is dropped. That
 * keeps the "never invent metrics / never upsell an overdue invoice" guardrails
 * alive no matter what the loop learns.
 */
function addRule(
  playbook: CsPlaybook,
  input: { text: string; source: PlaybookRule['source']; confidence: number; evidence: number },
  cycle: number,
  now: string,
): boolean {
  const text = input.text.trim().replace(/\s+/g, ' ').slice(0, 200);
  if (text.length < 10 || hasRule(playbook, text)) return false;

  if (playbook.rules.length >= PLAYBOOK_MAX_RULES) {
    const replaceable = playbook.rules.findIndex(
      (rule) => rule.source === 'learned' || rule.source === 'llm',
    );
    if (replaceable === -1) return false;
    playbook.rules.splice(replaceable, 1);
  }

  playbook.rules.push({
    id: `${input.source}-c${cycle}-${fnv1a(text).toString(36).slice(0, 6)}`,
    text,
    source: input.source,
    confidence: round(clamp(input.confidence, 0, 0.9), 2),
    evidence: Math.max(0, Math.round(input.evidence)),
    addedAt: now,
  });
  return true;
}

function bestAlternative(
  memory: CsMemory,
  segment: Segment,
  skillId: SkillId,
  exclude: CsAction,
): { action: CsAction; stats: Stats } | null {
  const definition = SKILL_BY_ID.get(skillId);
  if (!definition) return null;
  const options = definition.actions
    .filter((action) => action !== exclude)
    .map((action) => ({ action, stats: actionStats(memory, segment, skillId, action) }))
    .sort((left, right) => right.stats.rate - left.stats.rate);
  return options[0] ?? null;
}

export interface EvolutionResult {
  playbook: CsPlaybook;
  changes: string[];
}

/**
 * Apply observed outcomes to the playbook.
 *
 * Deterministic by design: given the same memory it produces the same playbook.
 * The model's critique is applied separately so a provider outage can never
 * block self-improvement.
 */
export function evolvePlaybook(
  playbook: CsPlaybook,
  memory: CsMemory,
  cycle: number,
  now = new Date().toISOString(),
): EvolutionResult {
  const changes: string[] = [];
  const next = structuredClone(playbook);
  pruneAvoids(memory, cycle);

  // 1. Global skill reliability nudges the weight.
  for (const definition of SKILLS) {
    const stats = skillStats(memory, definition.id);
    if (stats.attempts < 4) continue;
    const skill = next.skills.find((row) => row.id === definition.id);
    if (!skill) continue;
    const target = clamp(0.3 + stats.rate * 1.2, 0.4, 1.5);
    const updated = round(skill.weight * 0.6 + target * 0.4, 2);
    if (Math.abs(updated - skill.weight) >= 0.05) {
      changes.push(
        `Weight ${definition.id}: ${skill.weight} -> ${updated} after ${stats.successes}/${stats.attempts} wins.`,
      );
      skill.weight = updated;
    }
    if (stats.attempts >= 6 && stats.successes / stats.attempts >= 0.7) {
      const text = `${definition.id} is a reliable play: ${stats.successes}/${stats.attempts} wins across segments.`;
      if (
        !hasSemanticRule(next, 'reliability', '', definition.id) &&
        addRule(next, { text, source: 'learned', confidence: 0.75, evidence: stats.attempts }, cycle, now)
      ) {
        changes.push(`Rule added: ${definition.id} reliability.`);
      }
    }

    /**
     * Disable a skill only after a large sample of losses; re-enable as soon as
     * the evidence turns. The planner treats a disabled skill as "explore",
     * never as "ignore this client".
     */
    const rawRate = stats.attempts > 0 ? stats.successes / stats.attempts : 0;
    if (skill.enabled && stats.attempts >= 8 && rawRate < 0.25) {
      skill.enabled = false;
      changes.push(`Skill ${definition.id} disabled: ${stats.successes}/${stats.attempts} wins.`);
      const text = `${definition.id} is disabled after ${stats.successes}/${stats.attempts} wins; explore other actions before re-enabling it.`;
      addRule(next, { text, source: 'learned', confidence: 0.65, evidence: stats.attempts }, cycle, now);
    } else if (!skill.enabled && stats.attempts >= 4 && rawRate >= 0.45) {
      skill.enabled = true;
      changes.push(`Skill ${definition.id} re-enabled: ${stats.successes}/${stats.attempts} wins.`);
    }
  }

  // 2. Action-level evidence drives avoids and segment preferences.
  for (const pattern of memory.patterns) {
    const rawRate = pattern.attempts > 0 ? pattern.successes / pattern.attempts : 0;

    const losing =
      (pattern.attempts >= 2 && pattern.successes === 0) ||
      (pattern.attempts >= 3 && rawRate < 0.34);
    if (losing) {
      const alternative = bestAlternative(memory, pattern.segment, pattern.skillId, pattern.action);
      const altText =
        alternative && alternative.stats.attempts > 0
          ? `Try ${alternative.action} instead (${alternative.stats.successes}/${alternative.stats.attempts}).`
          : 'Change the approach before retrying.';
      const avoid: Avoid = {
        segment: pattern.segment,
        skillId: pattern.skillId,
        action: pattern.action,
        reason: `${pattern.successes}/${pattern.attempts} wins.`,
        addedAt: now,
        untilCycle: cycle + 4,
      };
      if (addAvoid(memory, avoid)) {
        changes.push(
          `Avoid ${pattern.action} for ${pattern.segment} ${pattern.skillId}: ${pattern.successes}/${pattern.attempts}.`,
        );
      }
      const text = `For ${pattern.segment}, do not use ${pattern.action} on ${pattern.skillId} (${pattern.successes}/${pattern.attempts}). ${altText}`;
      if (
        !hasSemanticRule(next, 'avoid', pattern.segment, pattern.skillId, pattern.action) &&
        addRule(
          next,
          {
            text,
            source: 'learned',
            confidence: 0.7,
            evidence: pattern.attempts,
          },
          cycle,
          now,
        )
      ) {
        changes.push(`Rule added: avoid ${pattern.action} for ${pattern.segment} ${pattern.skillId}.`);
      }
      continue;
    }

    // 3. A clear winner becomes the segment preference.
    if (pattern.attempts >= 2 && rawRate >= 0.6) {
      const key = preferenceKey(pattern.segment, pattern.skillId);
      const current = next.preferences[key];
      // The action is already the preference: no change, no duplicate rule.
      if (current === pattern.action) continue;
      const currentStats = current
        ? actionStats(memory, pattern.segment, pattern.skillId, current)
        : null;
      if (!current || !currentStats || rawRate > currentStats.rate + 0.1) {
        next.preferences[key] = pattern.action;
        changes.push(
          `Preference ${pattern.segment} ${pattern.skillId}: ${current ?? 'none'} -> ${pattern.action} (${pattern.successes}/${pattern.attempts}).`,
        );
        const text = `For ${pattern.segment} ${pattern.skillId}, ${pattern.action} works (${pattern.successes}/${pattern.attempts}); prefer it.`;
        if (
          !hasSemanticRule(next, 'prefer', pattern.segment, pattern.skillId, pattern.action) &&
          addRule(
            next,
            { text, source: 'learned', confidence: 0.7, evidence: pattern.attempts },
            cycle,
            now,
          )
        ) {
          changes.push(`Rule added: prefer ${pattern.action} for ${pattern.segment} ${pattern.skillId}.`);
        }
      }
    }
  }

  if (changes.length > 0) {
    next.version += 1;
    next.updatedAt = now;
    next.changelog.push({
      version: next.version,
      at: now,
      change: changes.slice(0, 6).join(' ').slice(0, 400),
    });
    next.changelog = next.changelog.slice(-PLAYBOOK_MAX_CHANGELOG);
  }

  return { playbook: normalizePlaybook(next, now), changes };
}

/**
 * First-run learning from the synthetic history file. Separate from
 * `evolvePlaybook` so the report can say exactly when history was absorbed.
 */
export function learnPlaybookFromHistory(
  playbook: CsPlaybook,
  memory: CsMemory,
  now = new Date().toISOString(),
): EvolutionResult {
  const result = evolvePlaybook(playbook, memory, 0, now);
  result.playbook.historyLearnedAt = now;
  if (result.changes.length === 0) {
    result.changes.push('History reviewed: no rule reached the evidence threshold.');
    result.playbook.updatedAt = now;
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Model critique (text only, strictly validated)                              */
/* -------------------------------------------------------------------------- */

const URL_PATTERN = /https?:\/\/|www\./i;

/**
 * Accept at most two model-proposed rules.
 *
 * A rule must name a real skill and be operational prose. Links, markup and
 * numbers that could be mistaken for data are rejected rather than escaped:
 * the officer's rulebook should read like an operator wrote it.
 */
export function sanitizeModelRules(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const accepted: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const text = entry.trim().replace(/\s+/g, ' ');
    if (text.length < 20 || text.length > 180) continue;
    if (URL_PATTERN.test(text)) continue;
    if (/[<>{}`]/.test(text)) continue;
    if (/\d{4,}/.test(text)) continue;
    if (!SKILLS.some((skill) => text.includes(skill.id))) continue;
    if (accepted.some((row) => row.toLowerCase() === text.toLowerCase())) continue;
    accepted.push(text);
    if (accepted.length >= 2) break;
  }
  return accepted;
}

export function applyModelCritique(
  playbook: CsPlaybook,
  critique: { note: string; rules: unknown[] },
  cycle: number,
  now = new Date().toISOString(),
): EvolutionResult {
  const next = structuredClone(playbook);
  const changes: string[] = [];
  const note = critique.note.trim().replace(/\s+/g, ' ').slice(0, 200);
  if (note.length >= 10) {
    next.notes = [...next.notes, note].slice(-MEMORY_MAX_NOTES);
    changes.push(`Model note recorded: ${note.slice(0, 80)}`);
  }

  for (const text of sanitizeModelRules(critique.rules)) {
    if (addRule(next, { text, source: 'llm', confidence: 0.4, evidence: 0 }, cycle, now)) {
      changes.push(`Model rule recorded (confidence 0.4): ${text.slice(0, 80)}`);
    }
  }

  if (changes.length > 0) {
    next.version += 1;
    next.updatedAt = now;
    next.changelog.push({
      version: next.version,
      at: now,
      change: `Model critique: ${changes.join(' ').slice(0, 360)}`,
    });
    next.changelog = next.changelog.slice(-PLAYBOOK_MAX_CHANGELOG);
  }

  return { playbook: normalizePlaybook(next, now), changes };
}

/* -------------------------------------------------------------------------- */
/* Prompt formatting                                                           */
/* -------------------------------------------------------------------------- */

export function playbookDigest(playbook: CsPlaybook): string {
  const skills = playbook.skills
    .map(
      (skill) =>
        `- ${skill.id} (weight ${skill.weight}, ${skill.enabled ? 'enabled' : 'disabled'}, preferred ${skill.preferredAction}): ${skill.strategy}`,
    )
    .join('\n');
  const rules = playbook.rules.map((rule) => `- [${rule.source}, conf ${rule.confidence}] ${rule.text}`).join('\n');
  const preferences = Object.entries(playbook.preferences)
    .map(([key, action]) => `- ${key} -> ${action}`)
    .join('\n');

  return [
    `Playbook version ${playbook.version}.`,
    `Skills:\n${skills}`,
    `Rules:\n${rules}`,
    preferences ? `Learned preferences:\n${preferences}` : 'Learned preferences: none yet.',
  ].join('\n\n');
}

export function playbookWeightOf(playbook: CsPlaybook, skillId: SkillId): number {
  return playbook.skills.find((skill) => skill.id === skillId)?.weight ?? 1;
}

/* -------------------------------------------------------------------------- */
/* Server adapter: public.cs_playbooks (migration 055)                         */
/* -------------------------------------------------------------------------- */

function supabaseMode(): boolean {
  return process.env.CS_MEMORY_STORE === 'supabase';
}

async function loadPlaybookFromSupabase(): Promise<CsPlaybook | null> {
  if (!supabaseMode()) return null;
  if (!(await isSupabaseReady())) return null;
  const client = serviceClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('cs_playbooks')
      .select('content')
      .eq('agent_slug', CS_AGENT_SLUG)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return normalizePlaybook((data as { content: unknown }).content);
  } catch (error) {
    console.warn(
      '[cs/playbook] cs_playbooks read failed, using the file store — apply 055_customer_success_officer.sql:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  }
}

async function savePlaybookToSupabase(playbook: CsPlaybook): Promise<void> {
  if (!supabaseMode()) return;
  if (!(await isSupabaseReady())) return;
  const client = serviceClient();
  if (!client) return;
  try {
    const { error } = await client.from('cs_playbooks').upsert(
      {
        agent_slug: CS_AGENT_SLUG,
        version: playbook.version,
        content: playbook,
        updated_at: new Date().toISOString(),
        updated_by: 'customer-success-officer',
      },
      { onConflict: 'agent_slug' },
    );
    if (error) throw new Error(error.message);
  } catch (error) {
    console.warn(
      '[cs/playbook] cs_playbooks write failed, keeping the file store:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}
