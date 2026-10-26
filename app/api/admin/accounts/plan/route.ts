import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { AccountError, accountById, updateAccountPlan } from '@/lib/accounts/server';
import { createPayment } from '@/lib/admin/payments';
import { createCommissionForPayment } from '@/lib/partners/server';
import { escapeHtml, sendTelegram } from '@/lib/telegram';
import { ADMIN_PAID_PLANS, ADMIN_PAYMENT_METHODS } from '@/lib/admin/types';

/**
 * POST /api/admin/accounts/plan — активация тарифа.
 *
 * Это не косметическая правка plan: действие фиксирует платёж, пишет audit log
 * и уведомляет Telegram. Если платёж не записался, план откатывается к
 * предыдущему — иначе в базе был бы оплаченный тариф без следа денег.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  accountId: z.string().uuid('Некорректный id аккаунта'),
  plan: z.enum(['start', 'growth', 'enterprise']),
  amount: z.number().finite().min(0, 'Сумма не может быть отрицательной').max(1_000_000),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата должна быть в формате YYYY-MM-DD')
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Некорректная дата'),
  method: z.enum(['bank_transfer', 'cash', 'card', 'other']),
  note: z.string().trim().max(1000).optional(),
});

function planLabel(plan: string): string {
  return ADMIN_PAID_PLANS.find((item) => item.id === plan)?.label ?? plan;
}

function methodLabel(method: string): string {
  return ADMIN_PAYMENT_METHODS.find((item) => item.id === method)?.label ?? method;
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные платежа' },
      { status: 400 },
    );
  }

  const { accountId, plan, amount, paidAt, method, note } = parsed.data;

  try {
    const account = await accountById(accountId);
    if (!account) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    const previousPlan = account.plan;
    const updated = await updateAccountPlan(accountId, plan);

    let payment;
    try {
      payment = await createPayment({
        accountId,
        plan,
        amount,
        paidAt,
        method,
        note,
        createdBy: actor,
      });
    } catch (paymentError) {
      // Плана без платежа быть не должно: откатываем, чтобы админ повторил
      // действие, а не искал вручную, почему деньги «не сошлись».
      await updateAccountPlan(accountId, previousPlan).catch((rollbackError) => {
        console.error(
          '[api/admin/plan] rollback failed:',
          rollbackError instanceof Error ? rollbackError.message : rollbackError,
        );
      });
      throw paymentError;
    }

    await logAdminAction({
      actor,
      action: 'plan_activated',
      entityType: 'account',
      entityId: accountId,
      details: {
        from: previousPlan,
        to: plan,
        amount,
        currency: 'GEL',
        paidAt,
        method,
        paymentId: payment.id,
      },
    });

    /**
     * Партнёрское начисление — после записи платежа. Ошибка здесь не отменяет
     * оплату: деньги уже приняты, тариф активирован, а комиссию можно
     * пересчитать/доначислить вручную. Поэтому только лог и флаг в ответе.
     */
    let affiliateCommission: {
      partnerId: string;
      commissionId: string;
      amount: number;
      rate: number;
    } | null = null;
    try {
      affiliateCommission = await createCommissionForPayment(accountId, amount);
    } catch (commissionError) {
      console.error(
        '[api/admin/plan] affiliate commission failed:',
        commissionError instanceof Error ? commissionError.message : commissionError,
      );
    }

    const telegram = await sendTelegram(
      [
        '<b>Тариф активирован</b>',
        '',
        `Клиника: ${escapeHtml(account.clinicName || 'без названия')}`,
        `Email: ${escapeHtml(account.email)}`,
        `Тариф: ${escapeHtml(planLabel(plan))}`,
        `Сумма: ${amount} GEL`,
        `Дата оплаты: ${escapeHtml(paidAt)}`,
        `Способ: ${escapeHtml(methodLabel(method))}`,
        affiliateCommission
          ? `Партнёру: ${affiliateCommission.amount} GEL (${affiliateCommission.rate}%)`
          : '',
        note ? `Заметка: ${escapeHtml(note)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );

    const response = NextResponse.json({
      ok: true,
      account: updated,
      payment: { id: payment.id, createdAt: payment.createdAt },
      affiliate: affiliateCommission
        ? {
            amount: affiliateCommission.amount,
            rate: affiliateCommission.rate,
            commissionId: affiliateCommission.commissionId,
          }
        : null,
      telegram,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/admin/plan]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось активировать тариф' }, { status: 500 });
  }
}
