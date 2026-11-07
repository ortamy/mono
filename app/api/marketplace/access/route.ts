import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import type { AccessResponse } from '@/lib/marketplace/api-types';
import {
  getAccessSnapshot,
  getOsCredits,
  getOsTier,
  getSubscription,
} from '@/lib/marketplace/subscriptions';

/**
 * GET /api/marketplace/access — «Agent OS» для кабинета.
 *
 * В отличие от `/api/marketplace/entitlements` (список купленных агентов), этот
 * роут отвечает на вопросы подписки:
 *   • есть ли живой период Agent OS и какой у него статус (trial/active/past_due);
 *   • когда конец периода и до какого числа действует grace;
 *   • сколько кредитов из 1000 осталось в общем пуле;
 *   • можно ли открыть кабинет / покупать агентов.
 *
 * Источник состояния — Postgres `account_access_snapshot` (108), а не поля
 * `accounts.plan`: после 105 их нет. Все данные — только своего аккаунта.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const [access, subscription, credits, os] = await Promise.all([
      getAccessSnapshot(account.id),
      getSubscription(account.id).catch(() => null),
      getOsCredits(account.id).catch(() => null),
      getOsTier().catch(() => null),
    ]);

    if (!access) {
      return NextResponse.json(
        { ok: false, error: 'Не удалось проверить подписку' },
        { status: 503 },
      );
    }

    const payload: AccessResponse = {
      ok: true,
      access: {
        state: access.state,
        os: access.os,
        canOpenDashboard: access.canOpenDashboard,
        canBuyAgents: access.canBuyAgents,
        periodEnd: access.periodEnd,
        graceEndsAt: access.graceEndsAt,
        blocked: access.blocked,
      },
      subscription: subscription
        ? {
            id: subscription.id,
            planId: subscription.planId,
            status: subscription.status,
            periodStart: subscription.periodStart,
            periodEnd: subscription.periodEnd,
            trialEndsAt: subscription.trialEndsAt,
            seats: subscription.seats,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          }
        : null,
      credits,
      os: os
        ? {
            slug: 'os-base',
            priceUsd: os.tier.priceUsd,
            termDays: os.tier.termDays,
          }
        : null,
    };

    const response = NextResponse.json(payload);
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/marketplace/access]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать подписку' }, { status: 500 });
  }
}
