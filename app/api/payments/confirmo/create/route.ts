import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { AccountError, accountByToken } from '@/lib/accounts/server';
import type { Account } from '@/lib/accounts/types';
import {
  ConfirmoError,
  confirmoConfigured,
  createConfirmoInvoice,
  encodeInvoiceReference,
  settlementCurrency,
} from '@/lib/payments/confirmo';
import { cryptoPlanById, parseCryptoPlanId } from '@/lib/payments/plans';
import { checkRateLimit } from '@/lib/rate-limit';
import { pageUrl } from '@/lib/site';

/**
 * POST /api/payments/confirmo/create — счёт на оплату тарифа криптой.
 *
 * Сессия проверяется ПЕРВОЙ, а аккаунт берётся из неё, а не из тела запроса:
 * иначе клиент мог бы выписать счёт на чужой аккаунт, и после оплаты тариф
 * активировался бы не тому, кто платил. Id аккаунта в теле не принимаем вообще.
 *
 * Ответ отдаёт только публичную ссылку на hosted checkout. API-ключ Confirmo и
 * текст ошибки провайдера наружу не уходят: ключ — секрет, а сырое сообщение
 * провайдера ничего не говорит клиенту и может содержать лишнее.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Пять счетов за десять минут на аккаунт. Оплата — редкое действие, а скрипт,
 * дёргающий создание счёта, зря нагружает и нас, и провайдера.
 */
const CREATE_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 5 };

const bodySchema = z.object({
  planId: z.string().trim().min(1, 'Укажите тариф').max(32),
});

/** Токен сессии из `Authorization: Bearer …` — та же схема, что в /api/account. */
function tokenFrom(request: NextRequest): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function POST(request: NextRequest) {
  let account: Account | null;
  try {
    account = await accountByToken(tokenFrom(request));
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[api/payments/confirmo/create]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось проверить сессию' }, { status: 500 });
  }

  if (!account) {
    return NextResponse.json(
      { ok: false, error: 'Сессия не найдена — войдите заново' },
      { status: 401 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте тариф' },
      { status: 400 },
    );
  }

  const plan = cryptoPlanById(parseCryptoPlanId(parsed.data.planId));
  if (!plan) {
    return NextResponse.json({ ok: false, error: 'Неизвестный тариф' }, { status: 400 });
  }

  const limit = await checkRateLimit(`payments:confirmo:create:${account.id}`, CREATE_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много попыток. Попробуйте позже.' },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  // Fail-closed: без ключа счёт не выставить, а притворяться, что «сейчас
  // откроется оплата», хуже честного 503 — клиент пойдёт искать проблему на
  // стороне банка.
  if (!confirmoConfigured()) {
    return NextResponse.json(
      { ok: false, code: 'NOT_CONFIGURED', error: 'Приём криптоплатежей не настроен' },
      { status: 503 },
    );
  }

  /*
   * Ссылки строим от публичного корня сайта (lib/site.ts), а не от request.url:
   * за прокси Render присылает внутренний адрес, и Confirmo вернул бы клиента на
   * недоступный хост. trailingSlash: true — поэтому путь со слэшем на конце,
   * иначе Next ответит 308-редиректом на уже оплаченный заказ.
   */
  const returnUrl = `${pageUrl('/dashboard')}?paid=1`;
  const notifyUrl = pageUrl('/api/payments/confirmo/callback');

  try {
    const invoice = await createConfirmoInvoice({
      amount: plan.amount,
      reference: encodeInvoiceReference(account.id, plan.id),
      returnUrl,
      notifyUrl,
      product: {
        name: `Тариф «${plan.title}» — AI-консьерж`,
        description: 'Подписка на AI-консьержа mono. Тариф включается автоматически после оплаты.',
      },
      // Чек и письмо от провайдера уходят на почту аккаунта: клиент не вводит
      // её повторно на checkout.
      customerEmail: account.email,
    });

    const response = NextResponse.json({
      ok: true,
      invoiceUrl: invoice.url,
      invoiceId: invoice.id,
      plan: plan.id,
      amount: plan.amount,
      // Валюта зачисления, а не валюта счёта (amount выставлен в USD): кабинет
      // по этому полю говорит клиенту, что он получит USDT/USDC на баланс.
      currency: settlementCurrency(),
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof ConfirmoError) {
      // Детали — в лог (уже без ключа), клиенту — понятное «попробуйте ещё раз».
      console.warn(
        '[api/payments/confirmo/create] provider error:',
        error.status,
        error.message,
      );
      return NextResponse.json(
        { ok: false, error: 'Платёжный провайдер не ответил. Попробуйте ещё раз.' },
        { status: 502 },
      );
    }

    console.error(
      '[api/payments/confirmo/create]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось создать счёт на оплату' },
      { status: 500 },
    );
  }
}
