import { serviceClient } from '@/lib/store/supabase';

import { canUseAgentMode, type AgentRunMode } from './capabilities';
import { creditLimit, currentPeriodDate } from './credits';
import { resolveEntitlementBySlug } from './entitlements';
import { getAccessSnapshot, getOsTier } from './subscriptions';
import type {
  AccountAccessSnapshot,
  MarketplaceEntitlement,
  MarketplaceLimits,
} from './types';

/**
 * Один гейт запуска агента.
 *
 * Раньше проверки были размазаны: `accounts.plan` + `account_installed_agents` +
 * `run-gate`. После Большого взрыва доступ отвечают только `subscriptions` и
 * `entitlements`:
 *
 *   1. Agent OS жива (trial/active/past_due в пределах grace) — Postgres
 *      `account_access_snapshot` (108), а не поле тарифа в аккаунте;
 *   2. аккаунт не заблокирован админом;
 *   3. у аккаунта есть product-entitlement на этот SKU;
 *   4. режим прогона входит в тариф;
 *   5. в общем пуле ОС есть кредиты (1000/мес).
 *
 * Fail closed: любая неизвестность (нет базы, нет счётчика, нет SKU) —
 * отказ, а не «пропустим на всякий случай».
 *
 * Кредиты — общий пул подписки (`os-base`), а не отдельный счётчик агента:
 * $29 продаёт 1000 кредитов на аккаунт. Поэтому `credits.productId` — это
 * product_id ОС, и именно его нужно передавать в `reserveCredits`.
 */

export type RunAccessFailureCode =
  | 'os-required'
  | 'blocked'
  | 'no-entitlement'
  | 'mode-not-allowed'
  | 'credits-not-configured'
  | 'quota-exceeded'
  | 'store-unavailable';

export interface RunAccessCredits {
  /** product_id SKU `os-base`: из него списываются кредиты. */
  productId: string;
  limit: number;
  used: number;
  remaining: number;
  /** `YYYY-MM-DD`, начало месяца UTC. */
  periodDate: string;
}

export type RunAccessResult =
  | {
      ok: true;
      snapshot: AccountAccessSnapshot;
      agent: MarketplaceEntitlement;
      /** Лимиты агента: страницы/артефакты/режимы для расчёта стоимости прогона. */
      limits: MarketplaceLimits;
      credits: RunAccessCredits;
    }
  | {
      ok: false;
      status: 403 | 429 | 503;
      code: RunAccessFailureCode;
      message: string;
      snapshot?: AccountAccessSnapshot;
    };

function failure(
  status: 403 | 429 | 503,
  code: RunAccessFailureCode,
  message: string,
  snapshot?: AccountAccessSnapshot,
): RunAccessResult {
  return { ok: false, status, code, message, ...(snapshot ? { snapshot } : {}) };
}

/** Сколько кредитов пула уже списано в этом месяце. null — счётчик не прочитан. */
async function usedCreditsThisMonth(
  accountId: string,
  osProductId: string,
  periodDate: string,
): Promise<number | null> {
  const client = serviceClient();
  if (!client) return null;

  const { data, error } = await client
    .from('usage_counters')
    .select('used_credits, reserved_credits')
    .eq('account_id', accountId)
    .eq('product_id', osProductId)
    .eq('period_start', periodDate)
    .maybeSingle();

  if (error) {
    console.warn('[marketplace/run-access] usage counter read failed:', error.message);
    return null;
  }
  if (!data) return 0;

  const used = Number(data.used_credits);
  const reserved = Number(data.reserved_credits);
  if (!Number.isFinite(used) || used < 0) return null;
  return used + (Number.isFinite(reserved) && reserved > 0 ? reserved : 0);
}

export async function requireRunAccess(input: {
  accountId: string;
  productSlug: string;
  mode: AgentRunMode;
}): Promise<RunAccessResult> {
  if (!input.accountId || !input.productSlug) {
    return failure(403, 'no-entitlement', 'Не указан аккаунт или агент');
  }

  // 1. Agent OS: единственный источник состояния — Postgres (108).
  const snapshot = await getAccessSnapshot(input.accountId).catch((error: unknown) => {
    console.warn(
      '[marketplace/run-access] snapshot failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  });

  if (!snapshot) {
    return failure(503, 'store-unavailable', 'Доступ временно не проверяется — запуск закрыт');
  }

  if (!snapshot.os || !['trial', 'active', 'past_due'].includes(snapshot.state)) {
    return failure(
      403,
      'os-required',
      'Запуск доступен только с активной подпиской Agent OS',
      snapshot,
    );
  }

  if (snapshot.blocked) {
    return failure(403, 'blocked', 'Аккаунт заблокирован администратором', snapshot);
  }

  // 2. Product-entitlement: купленный агент.
  const agent = await resolveEntitlementBySlug(input.accountId, input.productSlug).catch(
    (error: unknown) => {
      console.warn(
        '[marketplace/run-access] entitlement failed:',
        error instanceof Error ? error.message : error,
      );
      return null;
    },
  );

  if (!agent) {
    return failure(
      403,
      'no-entitlement',
      'Агент не куплен или срок доступа истёк',
      snapshot,
    );
  }

  // 3. Режим входит в тариф.
  if (!canUseAgentMode(agent.tier.tier, input.mode)) {
    return failure(
      403,
      'mode-not-allowed',
      `Режим «${input.mode}» не входит в тариф ${agent.tier.tier}`,
      snapshot,
    );
  }

  // 4. Общий пул кредитов Agent OS.
  const os = await getOsTier().catch((error: unknown) => {
    console.warn(
      '[marketplace/run-access] os tier failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  });

  if (!os) {
    return failure(503, 'store-unavailable', 'Тариф Agent OS не настроен — запуск закрыт', snapshot);
  }

  const limit = creditLimit(os.tier.limits);
  if (limit <= 0) {
    return failure(
      403,
      'credits-not-configured',
      'Лимит кредитов Agent OS не настроен — запуск закрыт',
      snapshot,
    );
  }

  const periodDate = currentPeriodDate();
  const used = await usedCreditsThisMonth(input.accountId, os.productId, periodDate);
  if (used === null) {
    return failure(503, 'store-unavailable', 'Счётчик кредитов недоступен — запуск закрыт', snapshot);
  }

  const remaining = Math.max(0, limit - used);
  if (remaining <= 0) {
    return {
      ok: false,
      status: 429,
      code: 'quota-exceeded',
      message: `Кредиты Agent OS исчерпаны: ${used} из ${limit}. Продлите подписку или дождитесь нового периода.`,
      snapshot,
    };
  }

  return {
    ok: true,
    snapshot,
    agent,
    limits: agent.limits,
    credits: {
      productId: os.productId,
      limit,
      used,
      remaining,
      periodDate,
    },
  };
}
