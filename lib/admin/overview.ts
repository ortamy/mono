import { listAccountsForAdmin } from '@/lib/accounts/server';
import { listParserFindings } from '@/lib/parser-findings';
import { countNewLeads } from '@/lib/leads/server';
import { storageMode } from '@/lib/store/supabase';
import { listWaitingSessions } from '@/lib/widget-sessions';
import {
  ADMIN_PLAN_ORDER,
  type AdminOverview,
  type AdminPlanCount,
  type AdminStats,
} from './types';

/**
 * Сборка среза для админки.
 *
 * Клиенты, диалоги и лиды читаются из тех же сторов, что и кабинет/виджет —
 * отдельной «админской» копии нет. Блок «Требует внимания» считается здесь же:
 * новые регистрации за 24 часа, исчерпанный лимит, выключенный виджет и
 * очередь HITL. Так у UI один источник правды и нет N+1 запросов с клиента.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function buildStats(
  accounts: Awaited<ReturnType<typeof listAccountsForAdmin>>,
  foundChats: Awaited<ReturnType<typeof listParserFindings>>,
  newLeads24h: number,
  waitingManagers: number,
): AdminStats {
  const countByPlan: Record<string, number> = {};
  let dialogsUsed = 0;
  const since = Date.now() - DAY_MS;
  let newAccounts24h = 0;

  for (const account of accounts) {
    countByPlan[account.plan] = (countByPlan[account.plan] ?? 0) + 1;
    dialogsUsed += account.dialogsUsed;
    if (Date.parse(account.createdAt) >= since) newAccounts24h += 1;
  }

  const byPlan: AdminPlanCount[] = ADMIN_PLAN_ORDER.map((plan) => ({
    plan,
    count: countByPlan[plan] ?? 0,
  }));

  return {
    totalAccounts: accounts.length,
    paidAccounts: accounts.filter((account) => account.plan !== 'free').length,
    trialAccounts: accounts.filter((account) => account.status === 'trial').length,
    limitAccounts: accounts.filter((account) => account.status === 'limit').length,
    disabledWidgets: accounts.filter((account) => account.status === 'disabled').length,
    dialogsUsed,
    foundWidgets: foundChats.length,
    newAccounts24h,
    waitingManagers,
    newLeads24h,
    byPlan,
  };
}

export async function buildAdminOverview(): Promise<AdminOverview> {
  const [accounts, foundChats, mode, newLeads24h] = await Promise.all([
    listAccountsForAdmin(),
    listParserFindings(),
    storageMode(),
    countNewLeads(24),
  ]);

  const waitingSessions = listWaitingSessions().map((session) => ({
    sessionId: session.sessionId,
    apiKey: session.apiKey,
    clientName: session.clientName,
    reason: session.reason,
    lastUserMessage: session.lastUserMessage,
    updatedAt: session.updatedAt,
  }));

  return {
    accounts,
    stats: buildStats(accounts, foundChats, newLeads24h, waitingSessions.length),
    foundChats,
    waitingSessions,
    storageMode: mode,
    generatedAt: new Date().toISOString(),
  };
}
