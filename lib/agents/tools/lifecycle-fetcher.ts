import { listAccountsForAdmin } from '@/lib/accounts/server';
import { daysUntilExpiry, planPhaseOf } from '@/lib/accounts/lifecycle';
import { listAdminActions } from '@/lib/admin/audit';
import type { AdminAccountRow } from '@/lib/admin/types';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import type { LifecycleAgentSlug } from '../action-types';

/**
 * «Зрение» агентов жизненного цикла (Phase 0).
 *
 * Здесь три роли берут факты для одного сообщения клиенту:
 *   • `client-onboarder`    — accounts.onboarding + сайт;
 *   • `revenue-guardian`    — accounts.plan_expires_at + retainers;
 *   • `support-concierge`   — widget_feedback + admin_actions.
 *
 * Модуль ничего не меняет и никогда не бросает: недоступный источник — это
 * отсутствие фактов, а не упавший запуск. Решение «кому пишем» принимает
 * детерминированный код (`resolveLifecycleTarget`), а не модель: иначе агент
 * выбирал бы клиента по настроению, и один и тот же запуск мог бы уйти разным
 * людям.
 *
 * Данные недоверенные: название компании и домен задаёт клиент. Текст блока
 * вызывающая сторона оборачивает в `wrapUntrusted` (executive.ts).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Новый аккаунт считаем «свежим» столько дней: дальше онбординг уже не новость. */
const ONBOARDING_WINDOW_DAYS = 14;
/** Горизонт «скоро истекает» — тот же, что EXPIRING_SOON_DAYS в админке. */
const EXPIRING_WINDOW_DAYS = 7;
/** Ретейнеры, которые пора выставлять. */
const RETAINER_HORIZON_DAYS = 7;
/** Окно негативных оценок виджета. */
const FEEDBACK_WINDOW_DAYS = 14;
/** Окно системных ошибок для проактивного сообщения. */
const ERRORS_WINDOW_DAYS = 7;

export interface LifecycleTarget {
  /** null — сообщение про ретейнер, у которого нет строки в `accounts`. */
  accountId: string | null;
  accountName: string;
  /** Почему выбран именно этот клиент: попадает в контекст промпта. */
  reason: string;
  /** Факты для промпта, по одной строке на показатель. */
  context: string;
}

interface RetainerDue {
  clientName: string;
  monthlyValueUsd: number;
  nextBillingDate: string;
  daysUntil: number;
}

interface FeedbackSummary {
  count: number;
  lastAt: string;
}

function daysSince(iso: string, now = Date.now()): number | null {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return null;
  return Math.floor((now - time) / DAY_MS);
}

function day(iso: string): string {
  return iso.slice(0, 10);
}

function yesNo(value: boolean): string {
  return value ? 'yes' : 'no';
}

/** Все аккаунты; ошибка чтения — пустой список, а не падение запуска. */
async function accountsSafe(): Promise<AdminAccountRow[]> {
  try {
    return await listAccountsForAdmin();
  } catch (error) {
    console.warn(
      '[agents/lifecycle] accounts read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return [];
  }
}

/**
 * Ретейнеры к выставлению. Таблица живёт только в Supabase (миграция 034);
 * в файловом режиме строк нет — это честный пустой список, а не ошибка.
 */
async function dueRetainers(): Promise<RetainerDue[]> {
  if (!(await isSupabaseReady())) return [];
  const client = serviceClient();
  if (!client) return [];

  const horizon = new Date(Date.now() + RETAINER_HORIZON_DAYS * DAY_MS).toISOString().slice(0, 10);
  try {
    const { data, error } = await client
      .from('retainers')
      .select('client_name, monthly_value_usd, next_billing_date')
      .eq('status', 'active')
      .lte('next_billing_date', horizon)
      .order('next_billing_date', { ascending: true })
      .limit(10);
    if (error) throw new Error(error.message);

    return ((data || []) as {
      client_name: string;
      monthly_value_usd: string | number | null;
      next_billing_date: string;
    }[]).map((row) => {
      const due = Date.parse(`${row.next_billing_date}T00:00:00Z`);
      return {
        clientName: row.client_name.slice(0, 120),
        monthlyValueUsd: Number(row.monthly_value_usd ?? 0),
        nextBillingDate: row.next_billing_date,
        daysUntil: Number.isFinite(due) ? Math.ceil((due - Date.now()) / DAY_MS) : 0,
      };
    });
  } catch (error) {
    console.warn(
      '[agents/lifecycle] retainers read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return [];
  }
}

/** Негативные оценки виджета по клиентам за последние две недели. */
async function negativeFeedback(): Promise<Map<string, FeedbackSummary>> {
  const summary = new Map<string, FeedbackSummary>();
  if (!(await isSupabaseReady())) return summary;
  const client = serviceClient();
  if (!client) return summary;

  const since = new Date(Date.now() - FEEDBACK_WINDOW_DAYS * DAY_MS).toISOString();
  try {
    const { data, error } = await client
      .from('widget_feedback')
      .select('client_id, created_at')
      .eq('rating', 'down')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);

    for (const row of (data || []) as { client_id: string | null; created_at: string }[]) {
      if (!row.client_id) continue;
      const previous = summary.get(row.client_id);
      summary.set(row.client_id, {
        count: (previous?.count ?? 0) + 1,
        // Данные приходят отсортированными по убыванию, поэтому первая запись — свежая.
        lastAt: previous?.lastAt ?? row.created_at,
      });
    }
    return summary;
  } catch (error) {
    console.warn(
      '[agents/lifecycle] widget feedback read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return summary;
  }
}

/** Системные ошибки LLM за последнюю неделю: повод для проактивного письма. */
async function recentErrors(): Promise<{ count: number; lastAt: string | null }> {
  try {
    const records = await listAdminActions(200);
    const since = Date.now() - ERRORS_WINDOW_DAYS * DAY_MS;
    const errors = records.filter(
      (record) => record.action === 'llm_error' && Date.parse(record.createdAt) >= since,
    );
    return {
      count: errors.length,
      lastAt: errors[0]?.createdAt ?? null,
    };
  } catch {
    return { count: 0, lastAt: null };
  }
}

/** Имя для промпта. Email клиента в промпт не попадает: это PII. */
function displayName(account: AdminAccountRow): string {
  return account.clinicName.trim() || `account ${account.id.slice(0, 8)}`;
}

/** Факты об аккаунте, одинаковые для всех трёх ролей. */
function accountContext(account: AdminAccountRow): string {
  const phase = planPhaseOf({ plan: account.plan, expiresAt: account.planExpiresAt });
  const left = daysUntilExpiry(account.planExpiresAt);
  const createdDays = daysSince(account.createdAt);
  // Отдельного поля widgetEnabled в AdminAccountRow нет: выключенный виджет
  // приходит как статус `disabled` (adminRowOf).
  const widgetOn = account.status !== 'disabled';

  return [
    `Company: ${displayName(account)}`,
    `Plan: ${account.plan} (${phase})`,
    account.planExpiresAt
      ? `Paid until: ${day(account.planExpiresAt)} (${left === null ? 'unknown' : `${left} days left`})`
      : 'Paid until: not set (free plan or legacy account)',
    `Dialogs: ${account.dialogsUsed} of ${account.dialogLimit}`,
    `Widget: ${widgetOn ? 'enabled' : 'disabled'}${account.blocked ? '; blocked' : ''}`,
    `Onboarding: name ${yesNo(account.onboarding.clinicName)}, knowledge ${yesNo(
      account.onboarding.knowledge,
    )}, snippet ${yesNo(account.onboarding.snippet)}`,
    `Website: ${account.domain || '(not set)'}`,
    `Created: ${day(account.createdAt)} (${createdDays === null ? 'unknown' : `${createdDays} days ago`})`,
  ].join('\n');
}

function retainerLines(retainers: RetainerDue[]): string {
  if (retainers.length === 0) return 'Retainers due within 7 days: none';
  return [
    'Retainers due within 7 days:',
    ...retainers.map(
      (row) =>
        `- ${row.clientName}: $${row.monthlyValueUsd}/month, due ${row.nextBillingDate} (${
          row.daysUntil <= 0 ? 'overdue' : `${row.daysUntil} days left`
        })`,
    ),
  ].join('\n');
}

/** Онбординг: новый аккаунт, у которого не закрыты шаги настройки. */
function onboardingTarget(accounts: AdminAccountRow[]): LifecycleTarget | null {
  const incomplete = accounts.filter(
    (account) =>
      !account.onboarding.knowledge || !account.onboarding.clinicName || !account.onboarding.snippet,
  );
  if (incomplete.length === 0) return null;

  const fresh = incomplete.filter((account) => {
    const age = daysSince(account.createdAt);
    return age !== null && age <= ONBOARDING_WINDOW_DAYS;
  });
  // Свежие аккаунты в приоритете; если их нет — берём самый новый незакрытый,
  // иначе функция молча ничего бы не делала на реальных данных.
  const candidate = (fresh.length > 0 ? fresh : incomplete).sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  )[0];

  const missing: string[] = [];
  if (!candidate.onboarding.clinicName) missing.push('company name');
  if (!candidate.onboarding.knowledge) missing.push('knowledge base');
  if (!candidate.onboarding.snippet) missing.push('widget snippet');

  const age = daysSince(candidate.createdAt);
  const isFresh = age !== null && age <= ONBOARDING_WINDOW_DAYS;

  return {
    accountId: candidate.id,
    accountName: displayName(candidate),
    reason: `onboarding incomplete${isFresh ? '' : ' (account is older than 14 days)'}`,
    context: [
      accountContext(candidate),
      `Missing onboarding steps: ${missing.join(', ')}`,
      isFresh ? 'The account is new: this is a good moment for a welcome message.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

/** Продление: просроченные, истекающие и упёршиеся в лимит аккаунты. */
async function revenueTarget(accounts: AdminAccountRow[]): Promise<LifecycleTarget | null> {
  const retainers = await dueRetainers();

  const expired: AdminAccountRow[] = [];
  const expiring: AdminAccountRow[] = [];
  const limited: AdminAccountRow[] = [];

  for (const account of accounts) {
    const phase = planPhaseOf({ plan: account.plan, expiresAt: account.planExpiresAt });
    const left = daysUntilExpiry(account.planExpiresAt);
    if (phase === 'expired') expired.push(account);
    else if (phase === 'expiring' && left !== null && left <= EXPIRING_WINDOW_DAYS) expiring.push(account);
    else if (account.status === 'limit') limited.push(account);
  }

  const candidate = expired[0] ?? expiring[0] ?? limited[0];
  if (candidate) {
    const phase = planPhaseOf({ plan: candidate.plan, expiresAt: candidate.planExpiresAt });
    const reason =
      phase === 'expired'
        ? 'subscription expired'
        : phase === 'expiring'
          ? 'subscription expires within 7 days'
          : 'free dialogue limit reached';
    return {
      accountId: candidate.id,
      accountName: displayName(candidate),
      reason,
      context: [accountContext(candidate), retainerLines(retainers)].join('\n'),
    };
  }

  const retainer = retainers[0];
  if (!retainer) return null;

  return {
    accountId: null,
    accountName: retainer.clientName,
    reason: retainer.daysUntil <= 0 ? 'retainer is overdue' : 'retainer is due this week',
    context: retainerLines(retainers),
  };
}

/** Поддержка: клиент с негативными оценками или системными ошибками. */
async function supportTarget(accounts: AdminAccountRow[]): Promise<LifecycleTarget | null> {
  const [feedback, errors] = await Promise.all([negativeFeedback(), recentErrors()]);

  const byFeedback = Array.from(feedback.entries()).sort((left, right) => right[1].count - left[1].count);
  const feedbackAccountId = byFeedback.find(([id]) => accounts.some((account) => account.id === id))?.[0];

  const limitAccount = accounts
    .filter((account) => account.status === 'limit')
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];

  // Ошибки в студии касаются всех, поэтому при их наличии выбираем самого
  // активного клиента: писать про деградацию тому, у кого нет диалогов, странно.
  const activeAccount = [...accounts]
    .filter((account) => account.dialogsUsed > 0 && !account.blocked)
    .sort((left, right) => right.dialogsUsed - left.dialogsUsed)[0];

  const account =
    (feedbackAccountId ? accounts.find((row) => row.id === feedbackAccountId) : null) ??
    limitAccount ??
    (errors.count > 0 ? activeAccount : undefined) ??
    null;

  if (!account) return null;

  const own = feedback.get(account.id);
  const lines = [
    accountContext(account),
    `Negative widget ratings (14 days): ${own?.count ?? 0}${own ? `, last at ${day(own.lastAt)}` : ''}`,
    `Studio-wide LLM errors (7 days): ${errors.count}${
      errors.lastAt ? `, last at ${day(errors.lastAt)}` : ''
    }`,
  ];

  return {
    accountId: account.id,
    accountName: displayName(account),
    reason: own
      ? 'recent negative widget ratings'
      : errors.count > 0
        ? 'recent system errors'
        : 'account is hitting the free limit',
    context: lines.join('\n'),
  };
}

/**
 * Выбрать получателя для роли.
 *
 * `requestedAccountId` приходит из запуска агента в админке и имеет приоритет:
 * администратор мог осознанно выбрать клиента. Если id передан, но аккаунт не
 * найден, возвращаем null: писать «первому попавшемуся» вместо выбранного —
 * хуже, чем не написать вовсе.
 */
export async function resolveLifecycleTarget(
  slug: LifecycleAgentSlug,
  requestedAccountId: string | null = null,
): Promise<LifecycleTarget | null> {
  const accounts = await accountsSafe();

  if (requestedAccountId) {
    const account = accounts.find((row) => row.id === requestedAccountId);
    if (!account) {
      console.warn('[agents/lifecycle] requested account not found:', requestedAccountId);
      return null;
    }
    return {
      accountId: account.id,
      accountName: displayName(account),
      reason: 'selected manually in the admin panel',
      context: accountContext(account),
    };
  }

  // Record, а не switch: новая роль обязана добавить сюда строку, иначе
  // TypeScript не соберётся, — молча вернуть undefined из async-функции нельзя.
  const pickers: Record<
    LifecycleAgentSlug,
    () => LifecycleTarget | null | Promise<LifecycleTarget | null>
  > = {
    'client-onboarder': () => onboardingTarget(accounts),
    'revenue-guardian': () => revenueTarget(accounts),
    'support-concierge': () => supportTarget(accounts),
  };

  return pickers[slug]();
}
