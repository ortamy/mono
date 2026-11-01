import { MRR_TARGET_USD } from '@/lib/admin/health-config';
import { buildAdminMetrics } from '@/lib/admin/metrics';
import type { AdminMetrics } from '@/lib/admin/metrics-types';
import { listActionQueue } from '@/lib/agents/tools/action-tools';
import { intentNeedsAttention, listIntentsForAdmin } from '@/lib/payments/intents';

import { deriveCroAlert } from './derive';
import type { CroAlert, CroInput } from './types';

/**
 * Gather the CRO fact sheet from the same stores the admin dashboard uses.
 *
 * No new tables and no model calls: MRR/leads/tokens come from
 * `buildAdminMetrics`, the queue from the Action Layer, and unpaid invoices
 * from `payment_intents` (the payments book contains only settled revenue).
 *
 * Every source is optional. A failed read becomes a warning and a zero value,
 * not a 500: a CRO that cannot see one number must still name the other leaks.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_DRAFT_HOURS = 24;
const MAX_WARNINGS = 6;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function lastDays(metrics: AdminMetrics, days: number): number {
  return sum(metrics.series.leads.slice(-days).map((point) => point.value));
}

function previousDays(metrics: AdminMetrics, days: number): number {
  const end = metrics.series.leads.length - days;
  const start = Math.max(0, end - days);
  return sum(metrics.series.leads.slice(start, end).map((point) => point.value));
}

function estimatedCost(totalTokens: number): number | null {
  const price = Number(process.env.LLM_COST_PER_1K_TOKENS_USD);
  if (!Number.isFinite(price) || price <= 0) return null;
  return round2((totalTokens / 1000) * price);
}

function emptyMetricsWarning(error: unknown): string {
  return `Метрики выручки не прочитаны: ${
    error instanceof Error ? error.message.slice(0, 160) : 'неизвестная ошибка'
  }`;
}

export async function gatherCroInput(now = new Date()): Promise<CroInput> {
  const warnings: string[] = [];

  let metrics: AdminMetrics | null = null;
  try {
    metrics = await buildAdminMetrics();
    warnings.push(...metrics.warnings.slice(0, 3));
  } catch (error) {
    warnings.push(emptyMetricsWarning(error));
  }

  let pendingDrafts: Awaited<ReturnType<typeof listActionQueue>> = [];
  try {
    pendingDrafts = await listActionQueue('pending');
  } catch (error) {
    warnings.push(
      `Очередь действий не прочитана: ${error instanceof Error ? error.message.slice(0, 160) : 'ошибка'}`,
    );
  }

  let intents: Awaited<ReturnType<typeof listIntentsForAdmin>> = [];
  try {
    intents = await listIntentsForAdmin(200);
  } catch (error) {
    warnings.push(
      `Счета на оплату не прочитаны: ${error instanceof Error ? error.message.slice(0, 160) : 'ошибка'}`,
    );
  }

  const nowMs = now.getTime();
  const staleDrafts = pendingDrafts
    .map((draft) => {
      const created = Date.parse(draft.createdAt);
      return {
        draft,
        hours: Number.isFinite(created) ? Math.max(0, (nowMs - created) / (60 * 60 * 1000)) : 0,
      };
    })
    .filter((row) => row.hours >= STALE_DRAFT_HOURS);
  const oldestDraftHours = staleDrafts.reduce((max, row) => Math.max(max, row.hours), 0);
  const staleDraftAgents = Array.from(
    new Set(
      staleDrafts
        .map((row) => row.draft.agentName?.trim() || row.draft.agentSlug?.trim() || '')
        .filter(Boolean),
    ),
  ).slice(0, 3);

  const underpaid = intents.filter((intent) => intent.status === 'underpaid');
  const openStuck = intents.filter(
    (intent) => intent.status === 'open' && intentNeedsAttention(intent, nowMs),
  );

  const mrrUsd = metrics?.kpi.mrr.current ?? 0;
  const paidClients = metrics?.health.billablePaidClients ?? 0;
  const totalTokens30 = metrics?.system.totalTokens ?? 0;

  return {
    generatedAt: now.toISOString(),
    mrrUsd: Math.round(mrrUsd),
    mrrTargetUsd: MRR_TARGET_USD,
    paidClients,
    paidTarget: metrics?.health.paidTarget ?? 10,
    leads7: metrics ? lastDays(metrics, 7) : 0,
    leadsPrev7: metrics ? previousDays(metrics, 7) : 0,
    leads30: metrics ? lastDays(metrics, 30) : 0,
    staleDrafts: staleDrafts.length,
    oldestDraftHours: Math.round(oldestDraftHours * 10) / 10,
    staleDraftAgents,
    pendingDrafts: pendingDrafts.length,
    expiredAccounts: metrics?.health.expiredAccounts ?? 0,
    expiringAccounts: metrics?.health.expiringAccounts ?? 0,
    underpaidIntents: underpaid.length,
    underpaidUsd: round2(sum(underpaid.map((intent) => intent.amountUsd))),
    openStuckIntents: openStuck.length,
    openStuckUsd: round2(sum(openStuck.map((intent) => intent.amountUsd))),
    waitingNow: metrics?.system.waitingNow ?? 0,
    llmRequests30: metrics?.system.llmRequests ?? 0,
    totalTokens30,
    estimatedCostUsd: estimatedCost(totalTokens30),
    storageMode: metrics?.storageMode ?? 'file',
    warnings: Array.from(new Set(warnings)).slice(0, MAX_WARNINGS),
  };
}

export async function buildCroAlert(now = new Date()): Promise<CroAlert> {
  return deriveCroAlert(await gatherCroInput(now));
}

/** Fact sheet for the model. The prompt wraps this in `wrapUntrusted`. */
export function formatCroBriefing(input: CroInput, alert: CroAlert): string {
  const blockers = alert.blockers
    .map(
      (blocker, index) =>
        `${index + 1}. [${blocker.severity}] ${blocker.title} — ${blocker.evidence}${
          blocker.moneyAtRiskUsd !== null ? ` Деньги под риском: $${Math.round(blocker.moneyAtRiskUsd)}.` : ''
        } → ${blocker.action}`,
    )
    .join('\n');

  return [
    `CRO DATA (${input.generatedAt})`,
    `MRR: $${input.mrrUsd} из $${input.mrrTargetUsd}; платных клиентов ${input.paidClients} из ${input.paidTarget}.`,
    `Лиды: 7 дней ${input.leads7} (предыдущие 7 дней ${input.leadsPrev7}), 30 дней ${input.leads30}.`,
    `Очередь действий: всего pending ${input.pendingDrafts}, из них старше 24 ч ${input.staleDrafts}; самый старый ${input.oldestDraftHours} ч; агенты: ${input.staleDraftAgents.join(', ') || 'нет'}.`,
    `Платежи: underpaid ${input.underpaidIntents} на $${input.underpaidUsd}; открытые дольше 30 минут ${input.openStuckIntents} на $${input.openStuckUsd}.`,
    `Аккаунты: просрочено ${input.expiredAccounts}, истекают в 7 дней ${input.expiringAccounts}.`,
    `HITL: ждут менеджера ${input.waitingNow}.`,
    `LLM за 30 дней: ${input.llmRequests30} запросов, ${input.totalTokens30} токенов, стоимость: ${
      input.estimatedCostUsd === null ? 'не настроена' : `$${input.estimatedCostUsd}`
    }. Учтены только вызовы с llm_request; запуски агентов usage не сохраняют.`,
    `Хранилище: ${input.storageMode}.`,
    `Правила CRO: ${alert.status}; следующее действие: ${alert.primaryAction}`,
    blockers ? `Блокеры по правилам:\n${blockers}` : 'Блокеров по правилам нет.',
    alert.dataGaps.length > 0 ? `Дыры в данных:\n${alert.dataGaps.map((gap) => `- ${gap}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function buildCroBriefing(now = new Date()): Promise<string> {
  const input = await gatherCroInput(now);
  return formatCroBriefing(input, deriveCroAlert(input));
}

/** Exported for the API route: rules + (optional) fresh agent run. */
export async function buildCroAlertWithWarnings(now = new Date()): Promise<{
  alert: CroAlert;
  input: CroInput;
}> {
  const input = await gatherCroInput(now);
  return { alert: deriveCroAlert(input), input };
}

/** Small helper for the report/route: "N days" without locale surprises. */
export function draftAgeHours(createdAt: string, now = Date.now()): number {
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, (now - parsed) / (60 * 60 * 1000));
}

/** Exported so a future scheduled job can reuse the same fact sheet. */
export const CRO_STALE_DRAFT_HOURS = STALE_DRAFT_HOURS;
export const CRO_DAY_MS = DAY_MS;
