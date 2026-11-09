import { listAccountsForAdmin } from '@/lib/accounts/server';
import { isDemoCabinetAccount } from '@/lib/accounts/demo';
import { planPhaseOf } from '@/lib/accounts/lifecycle';
import { listParserFindings } from '@/lib/parser-findings';
import { countNewLeads } from '@/lib/leads/server';
import { storageMode } from '@/lib/store/supabase';
import { listWaitingSessions, sessionCode } from '@/lib/widget-sessions';
import { listAdminOrders, summarizeAdminOrders } from './orders';
import {
  ADMIN_PLAN_ORDER,
  type AdminAccountRow,
  type AdminOrderRow,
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
 * Книга денег домешивается здесь, а не в `lib/accounts/server`: у стора
 * аккаунтов нет доступа к деньгам, и тянуть админский стор в него значило бы
 * перевернуть зависимости. После Большого взрыва это `orders`, а не удалённая
 * `payments`; срок доступа берётся из `grant_expires_at` заказа, потому что
 * колонок тарифа в `accounts` больше нет.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Заказы забираем с запасом: срок подписки выводится из самого позднего. */
const ORDERS_FOR_TERMS = 1000;

/** Статусы, у которых уже есть дата оплаты и срок доступа. */
const PAID_ORDER_STATUSES: readonly AdminOrderRow['status'][] = [
  'paid',
  'granted',
  'fulfilled',
];

/** Шлюз заказа → способ оплаты для колонки «Последний платёж». */
function paymentMethodOfOrder(order: AdminOrderRow): PaymentMethod {
  if (order.provider === 'blockbee') return 'crypto';
  if (order.provider === 'stripe') return 'card';
  return 'other';
}

interface PaymentIndex {
  lastPaidAt: Map<string, string>;
  lastAmount: Map<string, number>;
  lastCurrency: Map<string, string>;
  lastMethod: Map<string, PaymentMethod>;
  /** Самый поздний зафиксированный срок доступа из выданных заказов. */
  paidUntil: Map<string, string>;
}

function indexOrders(orders: readonly AdminOrderRow[]): PaymentIndex {
  const index: PaymentIndex = {
    lastPaidAt: new Map(),
    lastAmount: new Map(),
    lastCurrency: new Map(),
    lastMethod: new Map(),
    paidUntil: new Map(),
  };

  for (const order of orders) {
    if (!order.accountId) continue;

    if (PAID_ORDER_STATUSES.includes(order.status)) {
      // Книга приходит отсортированной по `created_at` (новые сверху) —
      // первая встреченная оплаченная запись и есть последний платёж клиента.
      if (!index.lastPaidAt.has(order.accountId)) {
        index.lastPaidAt.set(
          order.accountId,
          order.paidAt ?? order.requestedAt ?? order.createdAt,
        );
        index.lastAmount.set(order.accountId, order.amountUsd);
        index.lastCurrency.set(order.accountId, order.currency);
        index.lastMethod.set(order.accountId, paymentMethodOfOrder(order));
      }

      if (order.grantExpiresAt) {
        const previous = index.paidUntil.get(order.accountId);
        if (!previous || Date.parse(order.grantExpiresAt) > Date.parse(previous)) {
          index.paidUntil.set(order.accountId, order.grantExpiresAt);
        }
      }
    }
  }

  return index;
}

/**
 * Домешивает к строкам аккаунтов то, что знает только книга заказов:
 * последний платёж и срок подписки.
 *
 * Срок берётся из `grant_expires_at` оплаченного заказа — это факт, который
 * фиксируется до выдачи доступа. `paidUntilDerived` остаётся true: в `accounts`
 * срока больше нет (105 удалил колонки тарифа), поэтому админка обязана
 * отличать расчёт из книги от записи, которой не существует.
 */
function withPaymentTerms(accounts: AdminAccountRow[], index: PaymentIndex): AdminAccountRow[] {
  return accounts.map((account) => {
    const storedExpires = account.planExpiresAt;
    const derived = storedExpires ? null : (index.paidUntil.get(account.id) ?? null);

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
  const [accounts, foundChats, mode, newLeads24h, orders] = await Promise.all([
    listAccountsForAdmin(),
    listParserFindings(),
    storageMode(),
    countNewLeads(24, null, { includeDemo: false }),
    // Ошибка чтения книги не должна ронять обзор: без неё админка теряет
    // только «оплачено до» и последний платёж, а клиентов показывает.
    listAdminOrders({ limit: ORDERS_FOR_TERMS }).catch((error: unknown) => {
      console.warn(
        '[admin/overview] orders read failed:',
        error instanceof Error ? error.message : error,
      );
      return { orders: [], summary: summarizeAdminOrders([]) };
    }),
  ]);

  const rows = withPaymentTerms(accounts, indexOrders(orders.orders));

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
