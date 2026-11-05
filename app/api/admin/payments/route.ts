import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { listPayments } from '@/lib/admin/payments';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { listCatalog } from '@/lib/marketplace/catalog';
import type { AdminPaymentRow, AdminPaymentSummary, PaymentMethod } from '@/lib/admin/types';
import { paymentKindOf } from '@/lib/admin/types';

/**
 * POST /api/admin/payments — книга выручки для админки.
 *
 * Зачем отдельный роут, а не поле в `/api/admin/overview`: платежей за год
 * набирается несколько сотен, а вкладка «Клиенты» открывается на каждой
 * загрузке админки. Платить за книгу при просмотре списка клиентов незачем.
 *
 * Имя клиента подставляется здесь, а не в сторе: `lib/admin/payments` намеренно
 * не знает про аккаунты — он читает только деньги.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  /** 0 — всё время. Ограничено сверху: больше года админке не нужно. */
  days: z.number().int().min(0).max(366).optional(),
  accountId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(1000).optional(),
});

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = schema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400 },
    );
  }

  try {
    const [result, accounts, catalog] = await Promise.all([
      listPayments(parsed.data),
      listAccountsForAdmin(),
      listCatalog({ includeDraft: true, includeInactive: true }).catch(() => []),
    ]);

    const byId = new Map(accounts.map((account) => [account.id, account]));
    const productTitles = new Map(catalog.map((product) => [product.id, product.copy.ru.name]));

    const payments: AdminPaymentRow[] = result.payments.map((payment) => {
      const account = byId.get(payment.accountId);
      return {
        id: payment.id,
        accountId: payment.accountId || null,
        accountEmail: account?.email ?? '',
        accountName: account?.clinicName ?? '',
        plan: payment.plan,
        kind: paymentKindOf(payment.plan),
        productTitle: payment.productId ? (productTitles.get(payment.productId) ?? null) : null,
        tier: payment.tier ?? null,
        amount: payment.amount,
        currency: payment.currency,
        paidAt: payment.paidAt,
        method: payment.method as PaymentMethod,
        note: payment.note ?? '',
        provider: payment.provider ?? null,
        providerPaymentId: payment.providerPaymentId ?? null,
        valueForwarded: payment.valueForwarded ?? null,
        createdBy: payment.createdBy ?? null,
        createdAt: payment.createdAt,
      };
    });

    const summary: AdminPaymentSummary = result.totals;

    const response = NextResponse.json({ ok: true, payments, summary });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error('[api/admin/payments]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать платежи' }, { status: 500 });
  }
}
