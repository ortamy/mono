import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { listAccountsForAdmin } from '@/lib/accounts/server';
import {
  ADMIN_PLAN_ORDER,
  type AdminFoundChat,
  type AdminOverview,
  type AdminPlanCount,
  type AdminStats,
} from './types';

/**
 * Сборка среза для админки. Только сервер (`node:fs`).
 *
 * Клиенты читаются из того же файлового стора, что и кабинет
 * (lib/accounts/server.ts) — отдельной «админской» копии нет, иначе список
 * разошёлся бы с реальными аккаунтами. Находки парсера лежат в
 * data/found-chats.json и нужны только для цифры в аналитике.
 */

const FOUND_CHATS_PATH = join(process.cwd(), 'data', 'found-chats.json');

function readFoundChats(): AdminFoundChat[] {
  try {
    const parsed = JSON.parse(readFileSync(FOUND_CHATS_PATH, 'utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const value = item as { url?: unknown; widget?: unknown };
      if (typeof value.url !== 'string' || typeof value.widget !== 'string') return [];
      return [{ url: value.url, widget: value.widget }];
    });
  } catch {
    // Нет файла или битый JSON — парсер ещё не запускали; это не ошибка админки.
    return [];
  }
}

function buildStats(
  accounts: ReturnType<typeof listAccountsForAdmin>,
  foundChats: AdminFoundChat[],
): AdminStats {
  const countByPlan: Record<string, number> = {};
  let dialogsUsed = 0;

  for (const account of accounts) {
    countByPlan[account.plan] = (countByPlan[account.plan] ?? 0) + 1;
    dialogsUsed += account.dialogsUsed;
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
    byPlan,
  };
}

export function buildAdminOverview(): AdminOverview {
  const accounts = listAccountsForAdmin();
  const foundChats = readFoundChats();

  return {
    accounts,
    stats: buildStats(accounts, foundChats),
    foundChats,
    generatedAt: new Date().toISOString(),
  };
}
