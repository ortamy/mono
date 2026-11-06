import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { AccountError, accountById, setDashboardTier, updateAccountPlan } from '@/lib/accounts/server';
import { nextPlanExpiry } from '@/lib/accounts/lifecycle';
import { createPayment, findRecentDuplicatePayment } from '@/lib/admin/payments';
import { createCommissionForPayment, type CommissionResult } from '@/lib/partners/server';
import { isPartnerProduct, partnerProductLabel } from '@/lib/partners/products';
import { escapeHtml, sendTelegram } from '@/lib/telegram';
import { ADMIN_MAX_PLAN_PERIODS, ADMIN_PAID_PLANS, ADMIN_PAYMENT_METHODS } from '@/lib/admin/types';

/**
 * POST /api/admin/accounts/plan — активация тарифа.
 *
 * Это не косметическая правка plan: действие фиксирует платёж, продлевает срок
 * подписки, пишет audit log и уведомляет Telegram. Если платёж не записался,
 * план и срок откатываются к предыдущим — иначе в базе был бы оплаченный тариф
 * без следа денег.
 *
 * Три правки по итогам аудита MVP:
 *   1. Способ `crypto` больше не отвергается: UI предлагал его с самого начала,
 *      а схема принимала четыре значения из пяти, и выбор «Крипта» давал 400.
 *   2. Появилась валюта. Клиенты платят через TBC в лари, а книга выручки
 *      писала всё в USD: перевод в ₾ учитывался как доллары и завышал отчёт.
 *   3. Появился срок. Раньше оплата включала тариф «навсегда» — вопрос «кто не
 *      оплатил этот месяц» не имел ответа, а MRR только рос.
 *
 * Идемпотентность: у ручного платежа пустой `note`, поэтому уникальный индекс
 * на нём не защищает. Двойной клик по «Активировать» создавал вторую строку в
 * книге и второе партнёрское начисление — теперь похожий платёж за минуту
 * отвергается.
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
  method: z.enum(['bank_transfer', 'cash', 'card', 'crypto', 'other']),
  /** Валюта перевода. По умолчанию USD — цены витрины в долларах. */
  currency: z.enum(['USD', 'GEL']).default('USD'),
  /** Сколько периодов (месяцев) оплачено. Один период — 30 дней. */
  periods: z.number().int().min(1).max(ADMIN_MAX_PLAN_PERIODS).default(1),
  note: z.string().trim().max(1000).optional(),
  /**
   * Сегмент кабинета (миграция 054). Необязательное поле: старый клиент
   * админки его не присылает, и поведение остаётся прежним. Нужно, чтобы
   * контракт Agent OS включал Mid-Market-кабинет, а не только тариф.
   */
  dashboardTier: z.enum(['smb', 'mid', 'enterprise']).optional(),
  /**
   * Продукт партнёрской программы. Необязателен: у виджет-тарифа и криптооплаты
   * его нет, и тогда партнёр получает прежние 20% из `referrals.commission_rate`.
   * Для агентов маркетплейса ставка берётся из `PARTNER_POLICY` (20% с разовых
   * услуг, 25% с подписок), для исторических Client Flow / Agent OS / Custom
   * Architecture — замороженные 20/15/10. Единый список — `lib/partners/products.ts`.
   * Поле денежное (определяет сумму начисления), но не меняет тариф аккаунта:
   * план и продукт — разные сущности.
   */
  product: z
    .string()
    .trim()
    .refine(isPartnerProduct, { message: 'Неизвестный продукт партнёрской программы' })
    .optional(),
});

function planLabel(plan: string): string {
  return ADMIN_PAID_PLANS.find((item) => item.id === plan)?.label ?? plan;
}

function methodLabel(method: string): string {
  return ADMIN_PAYMENT_METHODS.find((item) => item.id === method)?.label ?? method;
}

/** YYYY-MM-DD в локали Тбилиси — для сообщения в Telegram. */
function dateLabel(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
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

  const { accountId, plan, amount, paidAt, method, currency, periods, note, product } =
    parsed.data;

  try {
    const account = await accountById(accountId);
    if (!account) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    const duplicate = await findRecentDuplicatePayment({ accountId, plan, amount, paidAt });
    if (duplicate) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Такой платёж уже записан минуту назад — обновите страницу, чтобы увидеть его',
        },
        { status: 409 },
      );
    }

    const previousPlan = account.plan;
    const previousStartedAt = account.planStartedAt ?? null;
    const previousExpiresAt = account.planExpiresAt ?? null;

    // Продление от max(дата оплаты, текущий срок): оплата заранее не сгорает,
    // оплата с опозданием не дарит просроченные дни.
    const expiresAt = nextPlanExpiry(previousExpiresAt, paidAt, periods);
    const updated = await updateAccountPlan(accountId, plan, {
      startedAt: new Date().toISOString(),
      expiresAt,
    });

    let payment;
    try {
      payment = await createPayment({
        accountId,
        plan,
        amount,
        currency,
        paidAt,
        method,
        note,
        createdBy: actor,
      });
    } catch (paymentError) {
      // Плана без платежа быть не должно: откатываем и тариф, и срок, чтобы
      // админ повторил действие, а не искал вручную, почему деньги «не сошлись».
      await updateAccountPlan(accountId, previousPlan, {
        startedAt: previousStartedAt ?? new Date().toISOString(),
        expiresAt: previousExpiresAt,
      }).catch((rollbackError) => {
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
        currency,
        periods,
        paidAt,
        method,
        expiresAt,
        paymentId: payment.id,
        product: product ?? null,
      },
    });

    /**
     * Партнёрское начисление — после записи платежа. Ошибка здесь не отменяет
     * оплату: деньги уже приняты, тариф активирован, а комиссию можно
     * пересчитать/доначислить вручную. Поэтому только лог и флаг в ответе.
     *
     * `paymentId` — ключ идемпотентности: даже если админ повторит активацию
     * (или два запроса придут одновременно), второе начисление по тому же
     * платежу не появится. Продукт определяет ставку 20/15/10.
     */
    let affiliateCommission: CommissionResult | null = null;
    try {
      affiliateCommission = await createCommissionForPayment({
        accountId,
        amount,
        currency,
        product: product ?? null,
        paymentId: payment.id,
      });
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
        `Компания: ${escapeHtml(account.clinicName || 'без названия')}`,
        `Email: ${escapeHtml(account.email)}`,
        `Тариф: ${escapeHtml(planLabel(plan))}`,
        `Сумма: ${amount} ${escapeHtml(currency)}`,
        `Периодов: ${periods}`,
        `Оплачено до: ${escapeHtml(dateLabel(expiresAt))}`,
        `Дата оплаты: ${escapeHtml(paidAt)}`,
        `Способ: ${escapeHtml(methodLabel(method))}`,
        affiliateCommission
          ? `Партнёру: $${affiliateCommission.amount} (${affiliateCommission.rate}%)${
              affiliateCommission.product
                ? ` · ${partnerProductLabel(affiliateCommission.product)}`
                : ''
            }${affiliateCommission.duplicate ? ' — уже начислено, повтор пропущен' : ''}`
          : '',
        note ? `Заметка: ${escapeHtml(note)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );

    let responseAccount = updated;
    /**
     * Сегмент кабинета — отдельно от тарифа и необязательно. Ошибка здесь не
     * отменяет оплату: деньги приняты, тариф включён. Админ увидит
     * `dashboardTierError` и сможет повторить (например, если миграция 054 ещё
     * не применена).
     */
    let dashboardTier: string | null = responseAccount.dashboardTier ?? null;
    let dashboardTierError: string | null = null;
    if (parsed.data.dashboardTier) {
      try {
        const withTier = await setDashboardTier(accountId, parsed.data.dashboardTier);
        responseAccount = withTier;
        dashboardTier = withTier.dashboardTier ?? null;
        await logAdminAction({
          actor,
          action: 'dashboard_tier_set',
          entityType: 'account',
          entityId: accountId,
          details: { tier: parsed.data.dashboardTier },
        });
      } catch (tierError) {
        dashboardTierError =
          tierError instanceof AccountError
            ? tierError.message
            : 'Не удалось обновить сегмент кабинета';
        console.error(
          '[api/admin/plan] dashboard tier failed:',
          tierError instanceof Error ? tierError.message : tierError,
        );
      }
    }

    const response = NextResponse.json({
      ok: true,
      account: responseAccount,
      dashboardTier,
      dashboardTierError,
      payment: { id: payment.id, createdAt: payment.createdAt },
      period: { startedAt: updated.planStartedAt ?? null, expiresAt: updated.planExpiresAt ?? null },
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
