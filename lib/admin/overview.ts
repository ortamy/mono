import { listAccountsForAdmin } from '@/lib/accounts/server';
import { isDemoCabinetAccount } from '@/lib/accounts/demo';
import { deriveExpiryFromPayments, planPhaseOf } from '@/lib/accounts/lifecycle';
import { listParserFindings } from '@/lib/parser-findings';
import { countNewLeads } from '@/lib/leads/server';
import { storageMode } from '@/lib/store/supabase';
import { listWaitingSessions, sessionCode } from '@/lib/widget-sessions';
import { listPayments } from './payments';
import {
  ADMIN_PLAN_ORDER,
  type AdminAccountRow,
  type AdminOverview,
  type AdminPlanCount,
  type AdminStats,
  type PaymentMethod,
} from './types';

/**
 * Сборка среза для админки.
 *
 * Клиенты, диалоги и лиды читаются из тех же сторов, что и кабинет/виджет —
 * отдельной «админской» копии нет. Блок «Требует внимания» считается здесь же:
 * новые регистрации за 24 часа, исчерпанный лимит, выключенный виджет, очередь
 * HITL, просроченные подписки и заблокированные аккаунты. Так у UI один
 * источник правды и нет N+1 запросов с клиента.
 *
 * Книга платежей домешивается здесь, а не в `lib/accounts/server`: у стора
 * аккаунтов нет доступа к деньгам, и тянуть админский стор в него значило бы
 * перевернуть зависимости. Заодно это единственное место, где известен и
 * аккаунт, и его платежи одновременно.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Платежи забираем с запасом: срок подписки выводится из самого позднего. */
const PAYMENTS_FOR_TERMS = 1000;

interface PaymentIndex {
  lastPaidAt: Map<string, string>;
  lastAmount: Map<string, number>;
  lastCurrency: Map<string, string>;
  lastMethod: Map<string, PaymentMethod>;
  paidDates: Map<string, string[]>;
}

function indexPayments(
  payments: Awaited<ReturnType<typeof listPayments>>['payments'],
): PaymentIndex {
  const index: PaymentIndex = {
    lastPaidAt: new Map(),
    lastAmount: new Map(),
    lastCurrency: new Map(),
    lastMethod: new Map(),
    paidDates: new Map(),
  };

  for (const payment of payments) {
    if (!payment.accountId) continue;

    // Книга приходит отсортированной по дате оплаты (новые сверху) — первая
    // встреченная запись и есть последний платёж клиента.
    if (!index.lastPaidAt.has(payment.accountId)) {
      index.lastPaidAt.set(payment.accountId, payment.paidAt);
      index.lastAmount.set(payment.accountId, payment.amount);
      index.lastCurrency.set(payment.accountId, payment.currency);
      index.lastMethod.set(payment.accountId, payment.method as PaymentMethod);
    }

    const dates = index.paidDates.get(payment.accountId);
    if (dates) dates.push(payment.paidAt);
    else index.paidDates.set(payment.accountId, [payment.paidAt]);
  }

  return index;
}

/**
 * Домешивает к строкам аккаунтов то, что знает только книга платежей:
 * последний платёж и срок подписки.
 *
 * Срок берётся из `accounts.plan_expires_at`. Если там пусто (запись до
 * миграции 018), он выводится из даты последнего платежа и помечается
 * `paidUntilDerived` — админка обязана отличать факт от расчёта, иначе
 * «оплачено до» будет выглядеть достовернее, чем есть.
 */
function withPaymentTerms(accounts: AdminAccountRow[], index: PaymentIndex): AdminAccountRow[] {
  return accounts.map((account) => {
    const storedExpires = account.planExpiresAt;
    const derived = storedExpires
      ? null
      : deriveExpiryFromPayments(index.paidDates.get(account.id) ?? [], 1);

    return {
      ...account,
      paidUntil: storedExpires ?? derived,
      paidUntilDerived: !storedExpires && Boolean(derived),
      lastPaidAt: index.lastPaidAt.get(account.id) ?? null,
      lastPaymentAmount: index.lastAmount.get(account.id) ?? null,
      lastPaymentCurrency: index.lastCurrency.get(account.id) ?? null,
      lastPaymentMethod: index.lastMethod.get(account.id) ?? null,
    };
  });
}

function buildStats(
  accounts: readonly AdminAccountRow[],
  foundChats: Awaited<ReturnType<typeof listParserFindings>>,
  newLeads24h: number,
  waitingManagers: number,
): AdminStats {
  // Демо-кабинет остаётся в таблице клиентов (это живая учётка для витрины),
  // но в счётчики обзора не входит: иначе «всего аккаунтов» и конверсия
  // считают демо как клиента. Витрин две — клиника и HR, предикат общий.
  const measuredAccounts = accounts.filter((account) => !isDemoCabinetAccount(account));
  const countByPlan: Record<string, number> = {};
  let dialogsUsed = 0;
  const since = Date.now() - DAY_MS;
  let newAccounts24h = 0;
  let blockedAccounts = 0;
  let expiredAccounts = 0;
  let expiringAccounts = 0;
  let openEndedAccounts = 0;

  for (const account of measuredAccounts) {
    countByPlan[account.plan] = (countByPlan[account.plan] ?? 0) + 1;
    dialogsUsed += account.dialogsUsed;
    if (Date.parse(account.createdAt) >= since) newAccounts24h += 1;
    if (account.blocked) blockedAccounts += 1;

    // Фаза считается по фактическому сроку (записанному или выведенному):
    // именно её администратор ищет глазами — «кто просрочен».
    const phase = planPhaseOf({ plan: account.plan, expiresAt: account.paidUntil });
    if (phase === 'expired') expiredAccounts += 1;
    else if (phase === 'expiring') expiringAccounts += 1;
    else if (phase === 'open') openEndedAccounts += 1;
  }

  const byPlan: AdminPlanCount[] = ADMIN_PLAN_ORDER.map((plan) => ({
    plan,
    count: countByPlan[plan] ?? 0,
  }));

  return {
    totalAccounts: measuredAccounts.length,
    paidAccounts: measuredAccounts.filter((account) => account.plan !== 'free').length,
    trialAccounts: measuredAccounts.filter((account) => account.status === 'trial').length,
    limitAccounts: measuredAccounts.filter((account) => account.status === 'limit').length,
    disabledWidgets: measuredAccounts.filter((account) => account.status === 'disabled').length,
    dialogsUsed,
    foundWidgets: foundChats.length,
    newAccounts24h,
    waitingManagers,
    newLeads24h,
    byPlan,
    blockedAccounts,
    expiredAccounts,
    expiringAccounts,
    openEndedAccounts,
  };
}

export async function buildAdminOverview(): Promise<AdminOverview> {
  const [accounts, foundChats, mode, newLeads24h, payments] = await Promise.all([
    listAccountsForAdmin(),
    listParserFindings(),
    storageMode(),
    countNewLeads(24, null, { includeDemo: false }),
    // Ошибка чтения книги не должна ронять обзор: без неё админка теряет
    // только «оплачено до» и последний платёж, а клиентов показывает.
    listPayments({ limit: PAYMENTS_FOR_TERMS }).catch((error: unknown) => {
      console.warn(
        '[admin/overview] payments read failed:',
        error instanceof Error ? error.message : error,
      );
      return { payments: [], totals: { count: 0, byCurrency: [] } };
    }),
  ]);

  const rows = withPaymentTerms(accounts, indexPayments(payments.payments));

  const now = Date.now();
  const waitingSessions = listWaitingSessions().map((session) => {
    const updatedMs = Date.parse(session.updatedAt);
    return {
      sessionId: session.sessionId,
      apiKey: session.apiKey,
      clientName: session.clientName,
      reason: session.reason,
      lastUserMessage: session.lastUserMessage,
      updatedAt: session.updatedAt,
      // Код и ссылка на тред — чтобы из админки можно было ответить адресно,
      // а не гадать, какую из ждущих сессий имеет в виду менеджер.
      code: sessionCode(session.sessionId),
      waitingMinutes: Number.isFinite(updatedMs) ? Math.max(0, Math.round((now - updatedMs) / 60_000)) : 0,
      telegramChatId: session.telegramChatId,
      telegramMessageIds: session.telegramMessageIds,
    };
  });

  return {
    accounts: rows,
    stats: buildStats(rows, foundChats, newLeads24h, waitingSessions.length),
    foundChats,
    waitingSessions,
    storageMode: mode,
    generatedAt: new Date().toISOString(),
  };
}
