import { NextResponse, type NextRequest } from 'next/server';

import { AccountError, accountById, updateAccountPlan } from '@/lib/accounts/server';
import type { Account } from '@/lib/accounts/types';
import { logAdminAction } from '@/lib/admin/audit';
import { createPayment, findPaymentByNote } from '@/lib/admin/payments';
import type { AdminPayment } from '@/lib/admin/payments';
import { createCommissionForPayment } from '@/lib/partners/server';
import {
  ConfirmoError,
  confirmoConfigured,
  confirmoWebhookConfigured,
  fetchConfirmoInvoice,
  parseConfirmoInvoice,
  parseInvoiceReference,
  verifyWebhookSignature,
  type ConfirmoInvoice,
} from '@/lib/payments/confirmo';
import { cryptoPlanById, type CryptoPaymentPlan } from '@/lib/payments/plans';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

/**
 * POST /api/payments/confirmo/callback — вебхук Confirmo об изменении счёта.
 *
 * Политика ответов целиком определяется retry-политикой провайдера: non-2xx →
 * повтор (до ~20 раз за сутки), 2xx → «принято, больше не звоните». Поэтому:
 *  - 5xx только там, где повтор действительно поможет (провайдер недоступен,
 *    БД лежит, нечем перепроверить счёт);
 *  - всё «повторять бессмысленно» (чужой reference, несуществующий аккаунт,
 *    дубликат, сумма меньше тарифа) — 2xx и зов админа в Telegram.
 *
 * Сумма уведомления не считается истиной: после `paid` счёт перепроверяется
 * через GET /api/v3/invoices/{id} — тело вебхука может быть устаревшим или
 * подделанным, а подпись подтверждает только отправителя.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Предел тела: уведомление счёта — это пара килобайт, 64 КБ уже аномалия. */
const MAX_BODY_BYTES = 64 * 1024;

/** Ниже 95% суммы тарифа считаем недоплатой: курс и комиссии дают 1–2%, не 5%. */
const MIN_AMOUNT_RATIO = 0.95;

/**
 * Telegram не должен задерживать ответ: провайдер ждёт его ~25 с, а канал
 * уведомлений — не наша зона SLA. Дольше трёх секунд не ждём: если Telegram
 * лежит, админ увидит событие в audit log.
 */
const TELEGRAM_TIMEOUT_MS = 3_000;

function json(body: Record<string, unknown>, status: number): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

/**
 * Уведомление админа. Ошибку не пробрасываем никогда: запись платежа уже
 * состоялась, и падать из-за Telegram нельзя — иначе Confirmo решит, что
 * уведомление не обработано, и будет повторять оплаченный заказ.
 */
async function notifyAdmin(text: string): Promise<void> {
  try {
    const result = await Promise.race([
      sendTelegram(text),
      new Promise<{ ok: false; error: string }>((resolve) =>
        setTimeout(() => resolve({ ok: false, error: 'таймаут' }), TELEGRAM_TIMEOUT_MS),
      ),
    ]);
    if (!result.ok) console.warn('[api/payments/confirmo/callback] telegram:', result.error);
  } catch (error) {
    console.warn(
      '[api/payments/confirmo/callback] telegram failed:',
      error instanceof Error ? error.message : error,
    );
  }
}

/**
 * Заметка платежа — она же ключ идемпотентности. Формат стабильный: по нему
 * `findPaymentByNote` отличает повтор вебхука от новой оплаты, поэтому менять
 * его без миграции существующих записей нельзя.
 */
function paymentNote(invoiceId: string): string {
  return `Confirmo invoice ${invoiceId}`;
}

/**
 * Сколько клиент заплатил в долларах.
 *
 * Счёт выставлен в USD (`currencyFrom`), поэтому сначала берём merchantAmount.
 * settlementAmount (USDT/USDC) — запасной вариант: стейблкоин считаем 1:1 к
 * доллару, иначе сверять нечем. `null` — суммы в уведомлении нет: тогда
 * проверять нечего и платёж принимаем по факту статуса.
 */
function paidAmountOf(invoice: ConfirmoInvoice): number | null {
  const merchant = invoice.merchantAmount;
  if (merchant.amount !== null && merchant.currency === 'USD') return merchant.amount;

  const settlement = invoice.settlementAmount;
  if (
    settlement.amount !== null &&
    (settlement.currency === 'USDT' || settlement.currency === 'USDC')
  ) {
    return settlement.amount;
  }

  return null;
}

/** Дата оплаты для записи платежа: `payments.paid_at` хранит YYYY-MM-DD. */
function paidAtDate(invoice: ConfirmoInvoice): string {
  const parsed = invoice.paidSince ? Date.parse(invoice.paidSince) : Number.NaN;
  const date = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  return date.toISOString().slice(0, 10);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Шапка сообщения об оплате: один формат и на успех, и на ручной разбор. */
function invoiceLines(invoice: ConfirmoInvoice): string {
  return [
    `Счёт: <code>${escapeHtml(invoice.id)}</code>`,
    `Статус: ${escapeHtml(invoice.status || '—')}`,
    `Reference: ${escapeHtml(invoice.reference ?? '—')}`,
  ].join('\n');
}

export async function POST(request: NextRequest) {
  // Content-Length проверяем до чтения, а фактическую длину — после: прокси
  // может не прислать заголовок, а тело всё равно придёт целиком.
  const declaredLength = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Тело запроса слишком большое' }, 413);
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return json({ ok: false, error: 'Тело запроса слишком большое' }, 413);
  }

  // Fail-closed: без пароля вебхука подпись проверить нечем, а принимать
  // уведомления без проверки — значит разрешить любому, кто знает URL,
  // активировать себе тариф.
  if (!confirmoWebhookConfigured()) {
    return json(
      { ok: false, code: 'NOT_CONFIGURED', error: 'Вебхук Confirmo не настроен' },
      503,
    );
  }

  // Подпись проверяем ДО разбора JSON: неподписанное тело не заслуживает даже
  // парсинга, а ошибки разбора не должны подсказывать атакующему формат.
  if (!verifyWebhookSignature(rawBody, request.headers.get('bp-signature'))) {
    return json({ ok: false, error: 'Неверная подпись уведомления' }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    // Подпись верна — значит тело испорчено на стороне провайдера. Повтор не
    // поможет, поэтому 2xx и ручной разбор.
    await notifyAdmin('<b>Confirmo: тело вебхука не разобралось как JSON</b>');
    return json({ ok: true, ignored: true }, 200);
  }

  const notification = parseConfirmoInvoice(payload);
  if (!notification.id) {
    await notifyAdmin('<b>Confirmo: в вебхуке нет id счёта</b>\nПроверьте уведомление вручную.');
    return json({ ok: true, ignored: true }, 200);
  }

  if (notification.status !== 'paid') {
    // pending / expired и прочие статусы нас не интересуют: денег ещё нет или
    // уже не будет. 2xx — чтобы провайдер не повторял это уведомление.
    return json({ ok: true, ignored: true }, 200);
  }

  // Перепроверка требует ключа API. Без него источник истины недоступен, а
  // активировать тариф по одному телу вебхука нельзя — пусть Confirmo повторит:
  // ключ могут успеть выдать в течение суток.
  if (!confirmoConfigured()) {
    return json(
      { ok: false, code: 'NOT_CONFIGURED', error: 'Проверка счёта Confirmo не настроена' },
      503,
    );
  }

  let verified: ConfirmoInvoice;
  try {
    verified = await fetchConfirmoInvoice(notification.id);
  } catch (error) {
    if (error instanceof ConfirmoError && error.transient) {
      // Документированный retry-safe путь: 5xx заставит Confirmo повторить
      // уведомление, попытка не потеряется.
      return json({ ok: false, error: 'Провайдер недоступен, повторите позже' }, 503);
    }

    await notifyAdmin(
      [
        '<b>Confirmo: счёт не удалось перепроверить</b>',
        invoiceLines(notification),
        `Причина: ${escapeHtml(error instanceof Error ? error.message : 'неизвестно')}`,
        '',
        'Тариф не активирован — проверьте оплату вручную.',
      ].join('\n'),
    );
    return json({ ok: true, ignored: true }, 200);
  }

  if (verified.status !== 'paid') {
    // Источник истины говорит, что оплаты нет: вебхук опередил фактическое
    // зачисление. Повторять нечего — следующий статус придёт своим вебхуком.
    return json({ ok: true, ignored: true }, 200);
  }

  const reference = parseInvoiceReference(verified.reference);
  if (!reference) {
    await notifyAdmin(
      [
        '<b>Confirmo: оплата без нашего reference</b>',
        invoiceLines(verified),
        'Тариф не активирован: не с чем связать платёж. Проверьте вручную.',
      ].join('\n'),
    );
    return json({ ok: true, ignored: true }, 200);
  }

  const plan: CryptoPaymentPlan | null = cryptoPlanById(reference.plan);
  if (!plan) {
    await notifyAdmin(
      [
        '<b>Confirmo: неизвестный тариф в reference</b>',
        invoiceLines(verified),
        `Тариф: ${escapeHtml(reference.plan)}`,
        'Тариф не активирован — проверьте вручную.',
      ].join('\n'),
    );
    return json({ ok: true, ignored: true }, 200);
  }

  let account: Account | null;
  try {
    account = await accountById(reference.accountId);
  } catch (error) {
    // Хранилище недоступно — транзиентно, повтор уведомления как раз для этого.
    console.error(
      '[api/payments/confirmo/callback] account lookup failed:',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: 'Хранилище недоступно, повторите позже' }, 503);
  }

  if (!account) {
    await notifyAdmin(
      [
        '<b>Confirmo: оплата за несуществующий аккаунт</b>',
        invoiceLines(verified),
        `Аккаунт: <code>${escapeHtml(reference.accountId)}</code>`,
        'Тариф не активирован. Деньги пришли — верните их или найдите клиента.',
      ].join('\n'),
    );
    return json({ ok: true, ignored: true }, 200);
  }

  const note = paymentNote(verified.id);

  let existing: Awaited<ReturnType<typeof findPaymentByNote>>;
  try {
    existing = await findPaymentByNote(note);
  } catch (error) {
    // Не знаем, обработан ли платёж. Повтор безопаснее двойной активации.
    console.error(
      '[api/payments/confirmo/callback] payment lookup failed:',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, error: 'Не удалось проверить платёж, повторите позже' }, 503);
  }

  if (existing) {
    // Идемпотентность: провайдер повторяет уведомление, пока не получит 2xx,
    // и после рестарта процесса мы обязаны узнать уже обработанный счёт.
    return json({ ok: true, duplicate: true }, 200);
  }

  const paidAmount = paidAmountOf(verified);
  if (paidAmount !== null && paidAmount < plan.amount * MIN_AMOUNT_RATIO) {
    // Недоплата: активировать тариф за половину суммы нельзя, а повтор
    // уведомления ничего не изменит — 2xx и ручное решение админа.
    await notifyAdmin(
      [
        '<b>Confirmo: оплата ниже тарифа</b>',
        '',
        `Клиника: ${escapeHtml(account.clinicName || 'без названия')}`,
        `Email: ${escapeHtml(account.email)}`,
        `Тариф: ${escapeHtml(plan.title)} ($${escapeHtml(String(plan.amount))})`,
        `Оплачено: $${escapeHtml(String(roundMoney(paidAmount)))}`,
        invoiceLines(verified),
        '',
        'Тариф НЕ активирован. Верните разницу или активируйте вручную.',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    return json({ ok: true, manual: true }, 200);
  }

  // В платёж пишем фактически полученную сумму: от неё же считается
  // партнёрская комиссия, и она должна соответствовать деньгам, а не прайсу.
  const amount = roundMoney(paidAmount ?? plan.amount);
  const paidAt = paidAtDate(verified);

  try {
    await updateAccountPlan(reference.accountId, plan.id);
  } catch (error) {
    if (error instanceof AccountError && error.status === 404) {
      // Аккаунт исчез между чтением и записью: повторять бессмысленно.
      await notifyAdmin(
        [
          '<b>Confirmo: аккаунт удалён до активации тарифа</b>',
          invoiceLines(verified),
          `Аккаунт: <code>${escapeHtml(reference.accountId)}</code>`,
        ].join('\n'),
      );
      return json({ ok: true, ignored: true }, 200);
    }

    console.error(
      '[api/payments/confirmo/callback] plan activation failed:',
      error instanceof Error ? error.message : error,
    );
    // План не записался — тариф не активирован, повтор уведомления доведёт дело.
    return json({ ok: false, error: 'Не удалось активировать тариф, повторите позже' }, 503);
  }

  let payment: AdminPayment;
  try {
    payment = await createPayment({
      accountId: reference.accountId,
      plan: plan.id,
      amount,
      currency: 'USD',
      paidAt,
      method: 'crypto',
      note,
      createdBy: 'confirmo',
    });
  } catch (paymentError) {
    // Тариф без платежа — это оплаченный тариф без следа денег. Откатываем
    // план, как в админской активации, и просим провайдера повторить.
    await updateAccountPlan(reference.accountId, account.plan).catch((rollbackError: unknown) => {
      console.error(
        '[api/payments/confirmo/callback] rollback failed:',
        rollbackError instanceof Error ? rollbackError.message : rollbackError,
      );
    });
    console.error(
      '[api/payments/confirmo/callback] payment write failed:',
      paymentError instanceof Error ? paymentError.message : paymentError,
    );
    return json({ ok: false, error: 'Не удалось записать платёж, повторите позже' }, 503);
  }

  /*
   * Партнёрское начисление — после записи платежа. Ошибка здесь не отменяет
   * оплату: деньги уже приняты, тариф активирован, комиссию можно доначислить
   * вручную (так же сделано в /api/admin/accounts/plan).
   */
  let commission: { amount: number; rate: number } | null = null;
  try {
    commission = await createCommissionForPayment(reference.accountId, amount);
  } catch (commissionError) {
    console.error(
      '[api/payments/confirmo/callback] affiliate commission failed:',
      commissionError instanceof Error ? commissionError.message : commissionError,
    );
  }

  await logAdminAction({
    actor: 'confirmo',
    action: 'plan_activated',
    entityType: 'account',
    entityId: reference.accountId,
    details: {
      source: 'confirmo',
      invoiceId: verified.id,
      from: account.plan,
      to: plan.id,
      amount,
      currency: 'USD',
      paidAt,
      method: 'crypto',
      paymentId: payment.id,
    },
  });

  await notifyAdmin(
    [
      '<b>Тариф оплачен криптой</b>',
      '',
      `Клиника: ${escapeHtml(account.clinicName || 'без названия')}`,
      `Email: ${escapeHtml(account.email)}`,
      `Тариф: ${escapeHtml(plan.title)}`,
      `Сумма: $${escapeHtml(String(amount))}`,
      `Дата оплаты: ${escapeHtml(paidAt)}`,
      commission
        ? `Партнёру: $${escapeHtml(String(commission.amount))} (${escapeHtml(String(commission.rate))}%)`
        : '',
      `Счёт: <code>${escapeHtml(verified.id)}</code>`,
    ]
      .filter(Boolean)
      .join('\n'),
  );

  return json({ ok: true }, 200);
}
