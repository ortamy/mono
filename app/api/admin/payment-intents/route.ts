import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { listCatalog } from '@/lib/marketplace/catalog';
import { intentNeedsAttention, listIntentsForAdmin } from '@/lib/payments/intents';
import type { AdminIntentRow, AdminIntentSummary, PaidPlan } from '@/lib/admin/types';
import { paymentKindOf } from '@/lib/admin/types';

/**
 * POST /api/admin/payment-intents — счета на криптооплату (BlockBee).
 *
 * Зачем: статусы `underpaid` и `expired` до этого существовали только в базе и
 * в Telegram. Недоплата — это деньги, которые уже пришли на адрес, но меньше
 * цены тарифа; без экрана её нельзя ни увидеть, ни довести до тарифа, ни
 * вернуть клиенту понятный ответ.
 *
 * Адрес счёта отдаём целиком: администратор сверяет его с блокчейном и с
 * дашбордом BlockBee. Это не секрет — адрес и так уходил клиенту.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const [intents, accounts, catalog] = await Promise.all([
      listIntentsForAdmin(),
      listAccountsForAdmin(),
      listCatalog({ includeDraft: true, includeInactive: true }).catch(() => []),
    ]);
    const byId = new Map(accounts.map((account) => [account.id, account]));
    const productTitles = new Map(catalog.map((product) => [product.id, product.copy.ru.name]));
    const now = Date.now();

    const rows: AdminIntentRow[] = intents.map((intent) => {
      const account = intent.accountId ? byId.get(intent.accountId) : undefined;
      const createdMs = Date.parse(intent.createdAt);
      return {
        id: intent.id,
        accountId: intent.accountId || null,
        accountEmail: account?.email ?? '',
        accountName: account?.clinicName ?? '',
        plan: intent.planId as PaidPlan,
        kind: paymentKindOf(intent.planId),
        productTitle: intent.productId ? (productTitles.get(intent.productId) ?? null) : null,
        tier: intent.tier ?? null,
        coin: intent.coin,
        addressIn: intent.addressIn,
        amountUsd: intent.amountUsd,
        status: intent.status,
        createdAt: intent.createdAt,
        expiresAt: intent.expiresAt,
        settledAt: intent.settledAt ?? null,
        ageMinutes: Number.isFinite(createdMs) ? Math.max(0, Math.round((now - createdMs) / 60_000)) : 0,
        needsAttention: intentNeedsAttention(intent, now),
      };
    });

    const summary: AdminIntentSummary = {
      open: rows.filter((row) => row.status === 'open').length,
      paid: rows.filter((row) => row.status === 'paid').length,
      expired: rows.filter((row) => row.status === 'expired').length,
      underpaid: rows.filter((row) => row.status === 'underpaid').length,
      needsAttention: rows.filter((row) => row.needsAttention).length,
    };

    const response = NextResponse.json({ ok: true, intents: rows, summary });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error('[api/admin/payment-intents]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать счета' }, { status: 500 });
  }
}
