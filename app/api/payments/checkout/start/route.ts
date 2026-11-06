import { createHash, randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isSameSite, normalizeCompetitorUrl } from '@/lib/competitor/url';
import { notifyPaymentProblem } from '@/lib/payments/activate';
import {
  BlockBeeError,
  TICKER_LABELS,
  blockbeeConfigured,
  blockbeeTicker,
  createBlockbeeAddress,
  createPaymentToken,
  isDomainVerificationError,
  parsePaymentToken,
} from '@/lib/payments/blockbee';
import {
  CHECKOUT_TTL_MINUTES,
  CheckoutStorageError,
  attachCheckoutIntent,
  createCheckoutSession,
  createCheckoutToken,
  expireCheckout,
} from '@/lib/payments/checkout';
import { notifyCheckoutStarted } from '@/lib/payments/checkout-notify';
import { createPaymentIntent } from '@/lib/payments/intents';
import { paymentQrDataUri } from '@/lib/payments/qr';
import { aeoServicePlanById } from '@/lib/payments/service-plans';
import { checkRateLimit } from '@/lib/rate-limit';
import { pageUrl, siteUrl } from '@/lib/site';

/**
 * POST /api/payments/checkout/start — счёт на разовую AEO-услугу.
 *
 * Это гостевой поток: аккаунта у клиента ещё нет, поэтому `accountId` в теле не
 * принимается вообще, а связка «кто платит» живёт в `aeo_checkout_sessions`
 * (email + id сессии в подписанном токене).
 *
 * Порядок важен:
 *   1. валидация и лимиты (IP + email) — до похода к провайдеру;
 *   2. BlockBee выдаёт адрес;
 *   3. сессия и интент пишутся в БД — и только потом адрес уходит клиенту.
 *      Иначе человек заплатит на адрес, которого нет ни в одной таблице.
 *
 * Ошибки провайдера маппятся так же, как в подписочном `/blockbee/create`:
 * домен не подтверждён — 503 и алерт админу, остальное — 502.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Счетов на IP за окно. Провайдеру каждый вызов создаёт forwarder-адрес. */
const START_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 5 };

/** Один email не должен генерировать счета пачками (абьюз/ошибка клика). */
const EMAIL_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 3 };

/** Алерт про неподтверждённый домен — не чаще раза в час. */
const DOMAIN_ALERT_COOLDOWN_MS = 60 * 60 * 1000;
let lastDomainAlertAt = 0;

const bodySchema = z.object({
  planId: z.enum(['aeo_starter', 'aeo_pro', 'aeo_competitor']),
  email: z.email('Укажите корректный email').max(190),
  /** Домен/URL, который проверяли. Влияет только на текст уведомления. */
  auditUrl: z.string().trim().max(500).optional().default(''),
  auditScore: z.number().int().min(0).max(100).optional(),
  lang: z.enum(['ru', 'en']).optional().default('ru'),
  /**
   * Согласие на обработку email. Для платной формы оно обязательно: без него
   * нельзя ни связаться с покупателем, ни показать статус.
   */
  consent: z
    .boolean()
    .refine((value) => value === true, { message: 'Нужно согласие на обработку данных' }),
  /** Honeypot: скрытое поле. Заполнено — это бот, счёт не выписываем. */
  website: z.string().max(200).optional().default(''),
  /**
   * URL конкурента для сравнения. Передается при старте чекаута aeo_competitor.
   * Сохраняется в metadata сессии и возвращается при успешной оплате.
   */
  competitorUrl: z.string().trim().max(500).optional().default(''),
  /**
   * ID аудита, для которого генерируется сравнение.
   * Нужен, чтобы привязать результат сравнения к конкретной сессии аудита.
   */
  auditSessionId: z.string().trim().max(200).optional().default(''),
});

function ipOf(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

/** В ключе лимита — хеш email, а не PII: ключи видны в rate_limits/логах. */
function emailKey(email: string): string {
  return createHash('sha256').update(email, 'utf8').digest('hex').slice(0, 32);
}

function fail(
  status: number,
  code: string,
  error: string,
  headers: Record<string, string> = {},
): NextResponse {
  const response = NextResponse.json({ ok: false, code, error }, { status });
  response.headers.set('cache-control', 'no-store');
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

export async function POST(request: NextRequest) {
  // ── 1. Лимиты и валидация ─────────────────────────────────────────────────
  const limit = await checkRateLimit(`payments:checkout:ip:${ipOf(request)}`, START_RATE_LIMIT);
  if (limit.limited) {
    return fail(
      429,
      'RATE_LIMITED',
      limit.retryAfter >= 60
        ? `Слишком много попыток. Попробуйте через ${Math.ceil(limit.retryAfter / 60)} мин.`
        : `Слишком много попыток. Попробуйте через ${limit.retryAfter} сек.`,
      { 'retry-after': String(limit.retryAfter) },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail(400, 'BAD_REQUEST', 'Ожидается JSON');
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return fail(400, 'BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Проверьте поля');
  }

  if (parsed.data.website) {
    // Не подсказываем боту, что его поймали: обычная ошибка валидации.
    return fail(400, 'BAD_REQUEST', 'Проверьте поля');
  }

  const email = parsed.data.email.trim().toLowerCase();
  const emailLimit = await checkRateLimit(
    `payments:checkout:email:${emailKey(email)}`,
    EMAIL_RATE_LIMIT,
  );
  if (emailLimit.limited) {
    return fail(
      429,
      'RATE_LIMITED',
      `Для этого email слишком много счетов. Попробуйте через ${Math.ceil(emailLimit.retryAfter / 60)} мин.`,
      { 'retry-after': String(emailLimit.retryAfter) },
    );
  }

  const plan = aeoServicePlanById(parsed.data.planId);
  if (!plan || plan.amount <= 0) {
    return fail(400, 'UNKNOWN_PLAN', 'Неизвестный тариф');
  }

  /*
   * Конкурентный апселл проверяется до похода к провайдеру: без URL конкурента,
   * контекста аудита и адреса своего сайта счёт невыполним — после оплаты
   * нечего сканировать и не с чем сравнивать. Деньги за такой заказ принимать
   * нельзя, поэтому это 400, а не «оплатите, потом разберёмся».
   */
  let competitorUrl: string | null = null;
  if (parsed.data.planId === 'aeo_competitor') {
    competitorUrl = normalizeCompetitorUrl(parsed.data.competitorUrl);
    if (!competitorUrl) {
      return fail(400, 'BAD_COMPETITOR_URL', 'Укажите корректный адрес сайта конкурента');
    }
    if (!parsed.data.auditSessionId) {
      return fail(400, 'MISSING_FIELDS', 'Не хватает контекста аудита для сравнения');
    }
    if (!parsed.data.auditUrl) {
      return fail(400, 'MISSING_FIELDS', 'Не хватает адреса вашего сайта для сравнения');
    }
    if (isSameSite(competitorUrl, parsed.data.auditUrl)) {
      // Конкурент == свой сайт: сравнение с самим собой — не оплачиваемая работа.
      return fail(400, 'SAME_SITE', 'Это ваш собственный сайт. Укажите сайт конкурента.');
    }
  }

  // Fail-closed: без ключа адрес не выставить, а притворяться, что «сейчас
  // откроется оплата», хуже честного 503.
  if (!blockbeeConfigured()) {
    return fail(503, 'NOT_CONFIGURED', 'Приём криптоплатежей не настроен');
  }

  // ── 2. Токен счёта и адрес провайдера ─────────────────────────────────────
  const checkoutId = randomUUID();
  const { token: checkoutToken, hash: publicTokenHash } = createCheckoutToken();

  let paymentToken: string;
  try {
    paymentToken = createPaymentToken({
      accountId: null,
      planId: plan.id,
      checkoutId,
      amountUsd: plan.amount,
    });
  } catch (error) {
    console.error(
      '[api/payments/checkout/start] payment token:',
      error instanceof Error ? error.message : error,
    );
    return fail(503, 'NOT_CONFIGURED', 'Приём криптоплатежей не настроен');
  }

  if (!parsePaymentToken(paymentToken)) {
    console.error('[api/payments/checkout/start] payment token is not verifiable');
    return fail(503, 'NOT_CONFIGURED', 'Приём криптоплатежей не настроен');
  }

  const callbackUrl = `${pageUrl('/api/payments/blockbee/callback')}?t=${encodeURIComponent(paymentToken)}`;

  try {
    const created = await createBlockbeeAddress({
      callbackUrl,
      ticker: blockbeeTicker(),
    });

    const labels = TICKER_LABELS[created.ticker];

    // ── 3. Сначала БД, потом адрес клиенту ──────────────────────────────────
    const session = await createCheckoutSession({
      id: checkoutId,
      publicTokenHash,
      email,
      planId: plan.id,
      amountUsd: plan.amount,
      auditUrl: parsed.data.auditUrl || null,
      auditScore: parsed.data.auditScore ?? null,
      lang: parsed.data.lang,
      coin: created.ticker,
      addressIn: created.addressIn,
      ttlMinutes: CHECKOUT_TTL_MINUTES,
      competitorUrl,
      auditSessionId:
        parsed.data.planId === 'aeo_competitor' ? parsed.data.auditSessionId.trim() : null,
    });

    try {
      const intent = await createPaymentIntent({
        token: paymentToken,
        accountId: null,
        checkoutId: session.id,
        planId: plan.id,
        coin: created.ticker,
        addressIn: created.addressIn,
        amountUsd: plan.amount,
        ttlMinutes: CHECKOUT_TTL_MINUTES,
      });

      // Связка нужна админке; вебхук найдёт сессию и по токену. Сбой обновления
      // не отменяет счёт — поэтому best-effort.
      await attachCheckoutIntent(session.id, intent.id).catch((error: unknown) => {
        console.warn(
          '[api/payments/checkout/start] intent link not stored:',
          error instanceof Error ? error.message : error,
        );
      });
    } catch (error) {
      // Без интента cron-сверка не увидит счёт: закрываем сессию и не отдаём
      // адрес. Деньги в этом сценарии ещё не двигались.
      await expireCheckout(session.id).catch(() => undefined);
      throw error;
    }

    await notifyCheckoutStarted(session);

    const response = NextResponse.json({
      ok: true,
      checkoutToken,
      address: created.addressIn,
      coin: created.ticker,
      asset: labels.asset,
      network: labels.network,
      amountUsd: plan.amount,
      plan: plan.id,
      planTitle: plan.title,
      qr: await paymentQrDataUri(created.addressIn),
      expiresAt: session.expiresAt,
      minimumCoin: created.minimumTransactionCoin,
    });
    // Адрес одноразовый и привязан к заявке: кэшировать его нельзя.
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof BlockBeeError) {
      console.warn(
        '[api/payments/checkout/start] provider error:',
        error.status,
        error.message,
      );

      if (isDomainVerificationError(error)) {
        if (Date.now() - lastDomainAlertAt > DOMAIN_ALERT_COOLDOWN_MS) {
          lastDomainAlertAt = Date.now();
          await notifyPaymentProblem('BlockBee: домен callback-URL не подтверждён (AEO)', {
            домен: siteUrl,
            'как исправить':
              'Dashboard → Profile settings → Domains → Add, затем HTTPS-файл /.well-known/blockbee-verification.txt',
          });
        }
        return fail(503, 'DOMAIN_NOT_VERIFIED', 'Приём криптоплатежей не настроен');
      }

      return fail(
        502,
        'PROVIDER_ERROR',
        'Платёжный провайдер не ответил. Попробуйте ещё раз.',
        { 'x-provider-status': String(error.status) },
      );
    }

    if (error instanceof CheckoutStorageError) {
      console.error('[api/payments/checkout/start] storage:', error.message);
      return fail(503, 'STORAGE_NOT_READY', 'Приём платежей временно недоступен');
    }

    console.error(
      '[api/payments/checkout/start]',
      error instanceof Error ? error.message : error,
    );
    return fail(500, 'INTERNAL', 'Не удалось создать счёт на оплату');
  }
}
