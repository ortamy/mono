import { randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { AccountError, accountById } from '@/lib/accounts/server';
import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { ADMIN_MAX_PLAN_PERIODS, ADMIN_PAYMENT_METHODS } from '@/lib/admin/types';
import {
  grantMarketplaceOrder,
  MarketplaceOrderStateError,
} from '@/lib/marketplace/activate';
import { createMarketplaceOrder, listMarketplaceOrders, updateMarketplaceOrder } from '@/lib/marketplace/orders';
import { getOsTier } from '@/lib/marketplace/subscriptions';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

/**
 * POST /api/admin/accounts/plan — ручная активация Agent OS.
 *
 * После Большого взрыва единственная продаваемая подписка — `os-base`
 * ($29 / 30 дней, миграция 107). Поэтому роут больше не пишет `accounts.plan`
 * и не ведёт отдельную книгу `payments`: он создаёт заказ в `orders` и выдаёт
 * доступ детерминированным `grantMarketplaceOrder` (subscriptions + entitlements).
 *
 * Почему не «план + платёж» двумя записями: в новой модели деньги и доступ
 * связаны через заказ. Одна запись `orders` — один источник правды; повторная
 * выдача по тому же заказу идемпотентна (`granted` — точка остановки).
 *
 * Сумма и число периодов приходят из админки: это ручной перевод, и админ
 * вправе зафиксировать фактически полученную сумму. Цена каталога нужна только
 * для срока и SKU; клиент по-прежнему не может прислать произвольный товар.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  accountId: z.string().uuid('Некорректный id аккаунта'),
  /**
   * Легаси-поля старой админки. Принимаем, но игнорируем: продаётся только
   * `os-base`. Оставляем в схеме, чтобы старый клиент не получал 400 на
   * незнакомое поле, а новый UI их не отправляет.
   */
  plan: z.string().trim().max(40).optional(),
  amount: z.number().finite().min(0, 'Сумма не может быть отрицательной').max(1_000_000),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата должна быть в формате YYYY-MM-DD')
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Некорректная дата'),
  method: z.enum(['bank_transfer', 'cash', 'card', 'crypto', 'other']),
  /** Валюта ручного перевода. После Big Bang — только USD. */
  currency: z.enum(['USD', 'GEL']).default('USD'),
  /** Сколько периодов (месяцев) оплачено. Один период — 30 дней. */
  periods: z.number().int().min(1).max(ADMIN_MAX_PLAN_PERIODS).default(1),
  note: z.string().trim().max(1000).optional(),
  /** Легаси-поля: сегмент кабинета и продукт партнёрской программы. */
  dashboardTier: z.enum(['smb', 'mid', 'enterprise']).optional(),
  product: z.string().trim().max(80).optional(),
});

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

/** Дата ручного перевода → `timestamptz`. Полдень UTC не сдвигает день. */
function paidAtIso(date: string): string {
  return new Date(`${date}T12:00:00.000Z`).toISOString();
}

/**
 * Двойной клик по «Активировать» не должен продлить подписку дважды.
 *
 * После успешной выдачи заказ уже `granted`, и уникальный индекс открытого
 * заказа его не поймает. Поэтому ищем свежий оплаченный заказ на ту же сумму и
 * дату: два реальных перевода за две минуты на одну сумму практически
 * невозможны, а ложный отказ стоит одного повторного нажатия.
 */
async function findRecentActivation(input: {
  accountId: string;
  amount: number;
  paidAtIso: string;
}): Promise<{ id: string } | null> {
  const orders = await listMarketplaceOrders({ accountId: input.accountId, limit: 10 });
  const cutoff = Date.now() - 2 * 60_000;

  const match = orders.find((order) => {
    if (order.kind !== 'subscription') return false;
    if (order.status !== 'granted' && order.status !== 'paid' && order.status !== 'fulfilled') {
      return false;
    }
    if (Math.abs(order.amountUsd - input.amount) >= 0.005) return false;
    if (order.paidAt?.slice(0, 10) !== input.paidAtIso.slice(0, 10)) return false;
    const created = Date.parse(order.createdAt);
    return Number.isFinite(created) && created >= cutoff;
  });

  return match ? { id: match.id } : null;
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

  if (parsed.data.currency === 'GEL') {
    return NextResponse.json(
      { ok: false, error: 'После перехода на Agent OS оплата принимается только в USD' },
      { status: 400 },
    );
  }

  const { accountId, amount, paidAt, method, periods, note } = parsed.data;

  try {
    const account = await accountById(accountId);
    if (!account) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    const os = await getOsTier();
    if (!os) {
      return NextResponse.json(
        { ok: false, error: 'Тариф Agent OS не найден — примените миграцию 107_pricing' },
        { status: 503 },
      );
    }

    const paymentDate = paidAtIso(paidAt);
    const duplicate = await findRecentActivation({
      accountId,
      amount,
      paidAtIso: paymentDate,
    });
    if (duplicate) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Такая активация уже прошла минуту назад — обновите страницу, чтобы увидеть заказ',
        },
        { status: 409 },
      );
    }

    const termDays = (os.tier.termDays ?? 30) * periods;

    /*
     * Заказ создаётся в статусе `requested`: деньги ещё не «подтверждены»
     * записью оплаты. `grantMarketplaceOrder(recordPayment: true)` проставит
     * `paid_at` и переведёт заказ в `granted`, а `activateSubscription` выдаст
     * период и os-entitlement. `note` — технический ключ идемпотентности,
     * поэтому свободный комментарий админа туда не кладём (он уйдёт в audit).
     */
    const { order: createdOrder, reused } = await createMarketplaceOrder({
      accountId,
      productId: os.productId,
      kind: 'subscription',
      skuId: 'os-base',
      tier: 'standard',
      status: 'requested',
      provider: 'manual',
      amountUsd: amount,
      termDays,
      note: `admin:${randomUUID()}`,
      source: 'admin',
    });

    /*
     * Открытый заказ мог остаться от клиента: он создаётся без суммы (цена
     * каталога) и без срока оплаты. Админ-активация — это ручной перевод с
     * фактической суммой, поэтому перед выдачей фиксируем её в заказе.
     */
    const order = reused
      ? ((await updateMarketplaceOrder(createdOrder.id, { amountUsd: amount, termDays })) ??
        createdOrder)
      : createdOrder;

    const granted = await grantMarketplaceOrder({
      orderId: order.id,
      actor,
      recordPayment: true,
      paidAt: paymentDate,
      method,
    });

    const updatedAccount = await accountById(accountId);
    if (!updatedAccount) {
      return NextResponse.json({ ok: false, error: 'Аккаунт исчез после активации' }, { status: 500 });
    }

    await logAdminAction({
      actor,
      action: 'plan_activated',
      entityType: 'account',
      entityId: accountId,
      details: {
        from: account.plan,
        to: 'os-base',
        orderId: order.id,
        status: granted.status,
        amount,
        currency: 'USD',
        periods,
        paidAt,
        method,
        expiresAt: granted.order.grantExpiresAt,
        note: note ?? null,
      },
    });

    const telegram = await sendTelegram(
      [
        '<b>Agent OS активирован</b>',
        '',
        `Компания: ${escapeHtml(account.clinicName || 'без названия')}`,
        `Email: ${escapeHtml(account.email)}`,
        `Тариф: Agent OS (os-base)`,
        `Сумма: ${amount} USD`,
        `Периодов: ${periods}`,
        `Оплачено до: ${escapeHtml(dateLabel(granted.order.grantExpiresAt ?? null))}`,
        `Дата оплаты: ${escapeHtml(paidAt)}`,
        `Способ: ${escapeHtml(methodLabel(method))}`,
        note ? `Заметка: ${escapeHtml(note)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );

    const response = NextResponse.json({
      ok: true,
      account: updatedAccount,
      order: {
        id: order.id,
        status: granted.order.status,
        amountUsd: granted.order.amountUsd,
        provider: granted.order.provider,
      },
      period: {
        startedAt: granted.order.requestedAt ?? null,
        expiresAt: granted.order.grantExpiresAt ?? null,
      },
      telegram,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    if (error instanceof MarketplaceOrderStateError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    }
    console.error('[api/admin/plan]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось активировать Agent OS' }, { status: 500 });
  }
}
