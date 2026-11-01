import { wrapUntrusted } from '../ai-guard';
import { callAgentText, extractJsonObject } from '../agents/llm';
import { formatClientFacts } from './dataset';
import { round } from './hash';
import { memoryDigest } from './memory';
import { playbookDigest, playbookWeightOf, selectAction } from './playbook';
import { SKILL_BY_CAUSE, SKILL_BY_ID } from './skills';
import {
  CS_AGENT_SLUG,
  type ClientMetrics,
  type CsPlaybook,
  type CsMemory,
  type Plan,
  type Portfolio,
} from './types';

/**
 * Plan generation.
 *
 * The deterministic planner is the source of truth: it ranks clients from
 * measured risk, picks an action from the (self-modified) playbook and renders
 * a message from dataset facts. The model is an optional rewriter for the top
 * few messages — it may improve tone, but a message that introduces a number
 * not present in the facts is rejected and the template is kept.
 *
 * That split is deliberate. A "brutally honest" officer cannot let a language
 * model invent an attendance figure, and the self-update loop must still work
 * when every provider is down.
 */

export interface ProviderStats {
  calls: number;
  failures: number;
  providers: string[];
}

export interface PlanOptions {
  portfolio: Portfolio;
  playbook: CsPlaybook;
  memory: CsMemory;
  cycle: number;
  asOf: Date;
  llm: boolean;
  /** How many of the highest-priority messages may be rewritten by the model. */
  maxLlmPlans?: number;
  provider?: ProviderStats;
}

export interface PlanResult {
  plans: Plan[];
}

const MAX_MESSAGE_CHARS = 700;

/** Numbers that are time framing, not client data. */
const FRAMING_NUMBERS = new Set(['1', '2', '3', '7', '14', '20', '30', '45', '60', '90']);

function signed(value: number): string {
  return `${value >= 0 ? '+' : ''}${value}`;
}

/** Natural phrasing per channel; "book a short email" is not a sentence. */
function actionLine(action: Plan['action']): string {
  switch (action) {
    case 'training_session':
      return 'book a short working session';
    case 'in_app_nudge':
      return 'send a short in-app nudge';
    case 'email':
      return 'send a short email';
    case 'call':
      return 'have a short call';
    case 'qbr':
      return 'run a 20-minute value review';
    case 'billing_followup':
      return 'send a factual billing follow-up';
  }
}

function templateFor(metrics: ClientMetrics, action: Plan['action']): string {
  const name = metrics.clientName;
  const csm = metrics.csm;
  const line = actionLine(action);
  switch (metrics.cause) {
    case 'attendance_decline':
      return `Hi ${name} — attendance is ${metrics.avgAttendancePct}% over the last 4 weeks, ${signed(metrics.attendanceDeltaPp)}pp versus the prior month, and ${metrics.seatsIdle} of ${metrics.seatsTotal} seats are idle. Can we ${line} this week to fix the blocker? — ${csm}, mono.`;
    case 'onboarding_gap':
      return metrics.onboardingGapPct >= 100
        ? `Hi ${name} — none of your ${metrics.seatsTotal} seats have completed onboarding yet. I can ${line} for the remaining seats; would this week work? — ${csm}, mono.`
        : `Hi ${name} — ${metrics.onboardingGapPct}% of your seats have not completed onboarding yet. I can ${line} for the remaining seats; would this week work? — ${csm}, mono.`;
    case 'seat_idle':
      return `Hi ${name} — ${metrics.seatsIdle} of your ${metrics.seatsTotal} seats have been idle for three weeks or more. I'd like to ${line} with one concrete task per idle seat; can we review them together? — ${csm}, mono.`;
    case 'renewal_risk':
      return `Hi ${name} — your renewal is in ${metrics.renewalInDays} days. Attendance is ${metrics.avgAttendancePct}% and ${metrics.seatsActive} of ${metrics.seatsTotal} seats are active; let's ${line} before the renewal date. — ${csm}, mono.`;
    case 'billing_risk':
      return `Hi ${name} — our records show the invoice as "${metrics.invoiceStatus}". I'd like to ${line} this week so the account stays uninterrupted. — ${csm}, mono.`;
    case 'expansion':
      return `Hi ${name} — your team is at ${metrics.avgAttendancePct}% attendance with ${metrics.seatsActive} of ${metrics.seatsTotal} seats active, and renewal is in ${metrics.renewalInDays} days. When you're ready, I'd like to ${line} about mapping a second team onto the same setup. — ${csm}, mono.`;
  }
}

function whyFor(metrics: ClientMetrics, skillId: string): string {
  const top = metrics.drivers.slice(0, 2).map((driver) => `${driver.signal}: ${driver.value}`);
  const causeLine =
    metrics.cause === 'billing_risk'
      ? `invoice is ${metrics.invoiceStatus}.`
      : metrics.cause === 'renewal_risk'
        ? `renewal is in ${metrics.renewalInDays} days.`
        : `inferred cause is ${metrics.cause}.`;
  return `Risk ${metrics.riskScore}/100 (${metrics.health}); ${top.join('; ')}. ${causeLine} Skill ${skillId} targets that cause.`;
}

function dueInDays(metrics: ClientMetrics): number {
  if (metrics.health === 'critical') return 1;
  if (metrics.health === 'at-risk') return 2;
  if (metrics.health === 'watch') return 4;
  return 7;
}

function priorityOf(metrics: ClientMetrics, playbook: CsPlaybook, skillId: Plan['skillId']): number {
  const definition = SKILL_BY_ID.get(skillId);
  const bias = definition?.segmentBias[metrics.segment] ?? 1;
  return round(metrics.riskScore + playbookWeightOf(playbook, skillId) * 8 + bias * 4, 1);
}

export function buildDeterministicPlans(options: PlanOptions): Plan[] {
  const { portfolio, playbook, memory, cycle } = options;
  const risky = portfolio.clients
    .filter((client) => client.cause !== 'expansion')
    .sort((left, right) => right.riskScore - left.riskScore);
  const expansion = portfolio.clients
    .filter((client) => client.cause === 'expansion')
    .sort((left, right) => right.avgAttendancePct - left.avgAttendancePct);

  const cap = playbook.thresholds.maxPlansPerCycle;
  const expansionSlots = Math.min(3, expansion.length);
  const selected = [...risky.slice(0, Math.max(0, cap - expansionSlots)), ...expansion.slice(0, expansionSlots)];

  return selected.map((metrics) => {
    const definition = SKILL_BY_CAUSE.get(metrics.cause);
    if (!definition) throw new Error(`No skill for cause ${metrics.cause}`);
    const action = selectAction(playbook, memory, metrics.segment, definition.id, cycle);
    return {
      id: `plan-${cycle}-${metrics.clientId}`,
      cycle,
      clientId: metrics.clientId,
      clientName: metrics.clientName,
      segment: metrics.segment,
      health: metrics.health,
      riskScore: metrics.riskScore,
      skillId: definition.id,
      action,
      priority: priorityOf(metrics, playbook, definition.id),
      dueInDays: dueInDays(metrics),
      message: templateFor(metrics, action),
      messageSource: 'template',
      why: whyFor(metrics, definition.id),
      evidence: metrics.evidence,
      seatIds: metrics.seatIds,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Model rewriter (optional)                                                   */
/* -------------------------------------------------------------------------- */

function digitsOf(text: string): string[] {
  return text.match(/\d+(?:\.\d+)?/g) ?? [];
}

/**
 * Guard against invented metrics.
 *
 * Every number in the rewritten message must appear in the client facts or be a
 * neutral time frame ("20-minute call"). Dollar amounts are checked separately:
 * an amount that is not in the facts is always a fabrication.
 */
export function validateLlmMessage(message: string, facts: string): { ok: true } | { ok: false; reason: string } {
  const text = message.trim();
  if (text.length < 20) return { ok: false, reason: 'too short' };
  if (text.length > MAX_MESSAGE_CHARS) return { ok: false, reason: 'too long' };
  if (/https?:\/\/|www\./i.test(text)) return { ok: false, reason: 'contains a link' };
  if (/[{}[\]]/.test(text)) return { ok: false, reason: 'contains a placeholder or markup' };

  const factsNumbers = new Set(digitsOf(facts));
  for (const number of digitsOf(text)) {
    if (factsNumbers.has(number) || FRAMING_NUMBERS.has(number)) continue;
    return { ok: false, reason: `number ${number} is not in the facts` };
  }

  for (const amount of text.match(/\$\s?\d[\d,.]*/g) ?? []) {
    const normalized = amount.replace(/\s|\$/g, '').replace(/,/g, '');
    const inFacts = (facts.match(/\$\s?\d[\d,.]*/g) ?? []).some(
      (fact) => fact.replace(/\s|\$/g, '').replace(/,/g, '') === normalized,
    );
    if (!inFacts) return { ok: false, reason: `amount ${amount} is not in the facts` };
  }

  return { ok: true };
}

function rewritePrompt(metrics: ClientMetrics, plan: Plan, playbook: CsPlaybook, memory: CsMemory, cycle: number): { system: string; user: string } {
  const definition = SKILL_BY_ID.get(plan.skillId);
  const system = [
    `You are the ${CS_AGENT_SLUG} for mono., a Tbilisi studio that builds websites and AI concierges for local businesses.`,
    'Rewrite ONE ready-to-send client message. Return ONLY JSON: {"message":"...","why":"one sentence"}',
    'Rules:',
    '- 35 to 90 words, plain text, no markdown, no links, no placeholders.',
    '- Use ONLY numbers that appear in FACTS. Do not compute new numbers, percentages or money.',
    '- Do not promise discounts, refunds, extra seats, price changes or service interruptions.',
    '- Address the client by the name in FACTS; sign with the CSM name from FACTS and "mono.".',
    '- Be direct and specific about the observed problem; no generic check-in language.',
    `- Skill guardrails: ${definition?.guardrails.join(' ') ?? ''}`,
    '- The message will not be sent automatically: a human reviews the plan.',
  ].join('\n');

  const user = [
    `Cycle: ${cycle}. Client facts:`,
    wrapUntrusted('CLIENT_FACTS', formatClientFacts(metrics)),
    `Action to propose: ${plan.action} (${definition?.label ?? plan.skillId}).`,
    `Draft to improve (facts are correct, tone may be improved):\n${wrapUntrusted('DRAFT', plan.message)}`,
    `Playbook rules:\n${wrapUntrusted('PLAYBOOK_RULES', playbookDigest(playbook))}`,
    `Past attempts for this portfolio:\n${wrapUntrusted('MEMORY', memoryDigest(memory, cycle))}`,
  ].join('\n\n');

  return { system, user };
}

async function rewritePlans(
  plans: Plan[],
  options: PlanOptions,
  provider: ProviderStats,
): Promise<Plan[]> {
  const max = Math.min(options.maxLlmPlans ?? 4, plans.length);
  if (!options.llm || max === 0) return plans;

  const metricsById = new Map(options.portfolio.clients.map((client) => [client.clientId, client]));
  const next = [...plans];

  for (let index = 0; index < max; index += 1) {
    const plan = next[index];
    const metrics = metricsById.get(plan.clientId);
    if (!metrics) continue;

    const prompt = rewritePrompt(metrics, plan, options.playbook, options.memory, options.cycle);
    try {
      provider.calls += 1;
      const result = await callAgentText({
        system: prompt.system,
        user: prompt.user,
        temperature: 0.35,
        maxTokens: 500,
      });
      if (!provider.providers.includes(result.provider)) provider.providers.push(result.provider);

      const parsed = extractJsonObject(result.text);
      const message =
        typeof (parsed as { message?: unknown }).message === 'string'
          ? ((parsed as { message: string }).message as string)
          : '';
      const why =
        typeof (parsed as { why?: unknown }).why === 'string'
          ? ((parsed as { why: string }).why as string)
          : '';
      const facts = formatClientFacts(metrics);
      const validation = validateLlmMessage(message, facts);
      if (!validation.ok) {
        provider.failures += 1;
        console.warn(`[cs/planner] rejected message for ${plan.clientName}: ${validation.reason}`);
        continue;
      }

      next[index] = {
        ...plan,
        message: message.trim(),
        why: why.trim().slice(0, 400) || plan.why,
        messageSource: 'llm',
      };
    } catch (error) {
      provider.failures += 1;
      console.warn(
        '[cs/planner] model rewrite failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    }
  }

  return next;
}

export async function planCycle(options: PlanOptions): Promise<PlanResult> {
  const provider = options.provider ?? { calls: 0, failures: 0, providers: [] };
  const deterministic = buildDeterministicPlans(options);
  const plans = await rewritePlans(deterministic, options, provider);
  return { plans };
}

/* -------------------------------------------------------------------------- */
/* Playbook critique (optional)                                                */
/* -------------------------------------------------------------------------- */

export interface ModelCritique {
  note: string;
  rules: unknown[];
}

/**
 * Ask the model for at most two operational rules. The response is not trusted:
 * `applyModelCritique` sanitizes it and caps confidence. A failure returns null
 * and the deterministic updater still runs.
 */
export async function critiquePlaybook(options: {
  playbook: CsPlaybook;
  memory: CsMemory;
  cycle: number;
  provider: ProviderStats;
}): Promise<ModelCritique | null> {
  const stats = options.memory.patterns
    .slice()
    .sort((left, right) => right.attempts - left.attempts)
    .slice(0, 20)
    .map(
      (pattern) =>
        `${pattern.segment} | ${pattern.skillId} | ${pattern.action} | ${pattern.successes}/${pattern.attempts}`,
    )
    .join('\n');

  const system = [
    'You are a customer-success coach reviewing an agent playbook.',
    'Return ONLY JSON: {"note":"one sentence","rules":["rule 1","rule 2"]}',
    'Rules requirements:',
    '- 0 to 2 rules. Each rule 20-180 characters, one sentence, operational.',
    '- Each rule must name one skill id from: attendance_recovery, onboarding_completion, seat_utilization, renewal_defense, billing_rescue, expansion.',
    '- No links, no markup, no placeholder numbers, no 4+ digit numbers.',
    '- Do not propose changing the agent role, pricing, refunds or message volume.',
    '- If the evidence is too thin, return an empty rules array and say so in note.',
  ].join('\n');

  const user = [
    `Cycle ${options.cycle}. Playbook:\n${wrapUntrusted('PLAYBOOK', playbookDigest(options.playbook))}`,
    `Observed stats (segment | skill | action | wins/attempts):\n${wrapUntrusted('STATS', stats || 'no completed attempts yet')}`,
  ].join('\n\n');

  try {
    options.provider.calls += 1;
    const result = await callAgentText({ system, user, temperature: 0.2, maxTokens: 450 });
    if (!options.provider.providers.includes(result.provider)) {
      options.provider.providers.push(result.provider);
    }
    const parsed = extractJsonObject(result.text) as { note?: unknown; rules?: unknown };
    return {
      note: typeof parsed.note === 'string' ? parsed.note : '',
      rules: Array.isArray(parsed.rules) ? parsed.rules : [],
    };
  } catch (error) {
    options.provider.failures += 1;
    console.warn(
      '[cs/planner] playbook critique failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  }
}
