import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { AccountError, accountByToken } from '@/lib/accounts/server';
import type { Account } from '@/lib/accounts/types';
import {
  BlockBeeError,
  TICKER_LABELS,
  blockbeeConfigured,
  blockbeeTicker,
  createBlockbeeAddress,
  createPaymentToken,
  isDomainVerificationError,
  isTronAddress,
  parsePaymentToken,
} from '@/lib/payments/blockbee';
import { notifyPaymentProblem } from '@/lib/payments/activate';
import { canBuyAddon } from '@/lib/payments/intelligence-activate';
import { createPaymentIntent, findReusableIntent } from '@/lib/payments/intents';
import { parsePaymentSku, resolvePaymentSku } from '@/lib/payments/sku';
import { usdToStable } from '@/lib/payments/plans';
import { paymentQrDataUri } from '@/lib/payments/qr';
import { checkRateLimit } from '@/lib/rate-limit';
import { pageUrl, siteUrl } from '@/lib/site';

/**
 * POST /api/payments/blockbee/create — адрес для оплаты тарифа криптой.
 *
 * Сессия проверяется ПЕРВОЙ, а аккаунт берётся из неё, а не из тела запроса:
 * иначе клиент мог бы выписать счёт на чужой аккаунт, и после оплаты тариф
 * активировался бы не тому, кто платил. Id аккаунта в теле не принимаем вообще.
 *
 * В отличие от шлюзов с hosted-checkout, BlockBee отдаёт только адрес: экран
 * оплаты рисует кабинет (`components/dashboard/crypto-checkout.tsx`). Поэтому
 * ответ содержит и адрес, и QR, и срок жизни счёта.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Счетов за окно на аккаунт. Реальных пользователей ограничивает не это число, а
 * переиспользование счёта ниже: уникальных адресов у человека максимум пять (три
 * тарифа и два аддона), остальное — повторные клики. Лимит остаётся страховкой от
 * скрипта, который выписывает forwarder-адреса пачками.
 */
const CREATE_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 8 };

/**
 * Сколько живёт счёт, который можно отдать повторно. Чуть меньше TTL интента
 * (30 минут): клиенту не должна достаться «почти истёкшая» касса с таймером на
 * две минуты.
 */
const REUSE_WINDOW_MS = 25 * 60 * 1000;

/** Счёт живёт столько же, сколько интент: адрес не должен «висеть» сутками. */
const INTENT_TTL_MINUTES = 30;

/**
 * Как часто напоминать админу про неподтверждённый домен. Клиент может жать
 * кнопку несколько раз подряд, а один и тот же инцидент в чате нужен один раз.
 */
const DOMAIN_ALERT_COOLDOWN_MS = 60 * 60 * 1000;
let lastDomainAlertAt = 0;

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
    console.error('[api/payments/blockbee/create]', error instanceof Error ? error.message : error);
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

  const requestedSku = parsePaymentSku(parsed.data.planId);
  if (!requestedSku) {
    return NextResponse.json({ ok: false, error: 'Неизвестный тариф' }, { status: 400 });
  }

  // Тариф и аддон — один каталог счетов. У аддона может быть не задана цена:
  // это не «неизвестный тариф», а ненастроенный продукт, поэтому 503.
  const sku = resolvePaymentSku(requestedSku);
  if (!sku) {
    return NextResponse.json(
      { ok: false, code: 'NOT_CONFIGURED', error: 'Оплата этого уровня пока не настроена' },
      { status: 503 },
    );
  }

  /*
   * AEO-услуги продаются только гостевым чекаутом на /ai-search. Если пустить
   * их сюда, аккаунт получил бы «оплату» без `activatePlan`, а $199 услуги
   * столкнулись бы с $199 подписки «Премиум».
   */
  if (sku.kind === 'service') {
    return NextResponse.json(
      { ok: false, code: 'WRONG_CHECKOUT', error: 'Этот тариф оплачивается на странице аудита' },
      { status: 400 },
    );
  }

  if (sku.kind === 'addon') {
    const check = canBuyAddon(account, sku.level);
    if (!check.allowed) {
      return NextResponse.json(
        {
          ok: false,
          code: 'ADDON_NOT_AVAILABLE',
          error:
            check.reason === 'lower-active'
              ? 'У вас уже действует более высокий уровень'
              : check.reason === 'already-active'
                ? 'Этот уровень уже активен бессрочно'
                : 'Этот уровень уже входит в ваш тариф',
        },
        { status: 409 },
      );
    }
  }

  // Fail-closed: без ключа адрес не выставить, а притворяться, что «сейчас
  // откроется оплата», хуже честного 503 — клиент пойдёт искать проблему на
  // стороне своего кошелька.
  if (!blockbeeConfigured()) {
    return NextResponse.json(
      { ok: false, code: 'NOT_CONFIGURED', error: 'Приём криптоплатежей не настроен' },
      { status: 503 },
    );
  }

  /*
   * Переиспользование счёта — ДО rate-limit и до запроса к провайдеру.
   *
   * Переключение тарифов в модалке («Старт → Рост → Старт») иначе выписывает
   * новый адрес на каждый клик: пользователь упирается в лимит за десять секунд,
   * а BlockBee плодит forwarder-адреса. Тот же аккаунт и тот же тариф безопасно
   * получить повторно — клиент увидит тот же QR.
   */
  const reusable = await findReusableIntent(account.id, sku.id, REUSE_WINDOW_MS).catch(
    (error: unknown) => {
      console.warn(
        '[api/payments/blockbee/create] reuse lookup failed:',
        error instanceof Error ? error.message : error,
      );
      return null;
    },
  );

  if (reusable) {
    const labels = TICKER_LABELS[blockbeeTicker()];
    const response = NextResponse.json({
      ok: true,
      address: reusable.addressIn,
      coin: reusable.coin,
      asset: labels.asset,
      network: labels.network,
      amountUsd: reusable.amountUsd,
      plan: sku.id,
      planTitle: sku.title,
      qr: await paymentQrDataUri(reusable.addressIn),
      expiresAt: reusable.expiresAt,
      minimumCoin: 0,
      reused: true,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  }

  const limit = await checkRateLimit(`payments:blockbee:create:${account.id}`, CREATE_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      {
        // Клиенту нужно знать, сколько ждать: без числа сообщение «попробуйте
        // позже» заставляет жать кнопку ещё раз и продлевать ожидание.
        ok: false,
        code: 'RATE_LIMITED',
        error:
          limit.retryAfter >= 60
            ? `Слишком много попыток. Попробуйте через ${Math.ceil(limit.retryAfter / 60)} мин.`
            : `Слишком много попыток. Попробуйте через ${limit.retryAfter} сек.`,
      },
      { status: 429, headers: { 'retry-after': String(limit.retryAfter) } },
    );
  }

  // Адрес выплаты не обязателен (BlockBee возьмёт его из дашборда), но если он
  // задан и это не TRON-адрес, лучше узнать об этом сейчас, чем после оплаты.
  if (process.env.BLOCKBEE_ADDRESS_OUT && !isTronAddress(process.env.BLOCKBEE_ADDRESS_OUT)) {
    console.warn(
      '[api/payments/blockbee/create] BLOCKBEE_ADDRESS_OUT не похож на TRON-адрес — используется адрес из дашборда BlockBee',
    );
  }

  const token = createPaymentToken({ accountId: account.id, planId: sku.id });
  const verified = parsePaymentToken(token);
  if (!verified) {
    // Значит, секрет токена отсутствует или непригоден: счёт выставить нельзя.
    console.error('[api/payments/blockbee/create] payment token is not verifiable');
    return NextResponse.json(
      { ok: false, code: 'NOT_CONFIGURED', error: 'Приём криптоплатежей не настроен' },
      { status: 503 },
    );
  }

  /*
   * Callback-URL уникален для каждого счёта (в нём токен): по документации
   * BlockBee на повторный запрос с тем же callback возвращает тот же адрес —
   * двойной клик клиента не наплодит счетов. Ссылку строим от публичного корня
   * сайта, а не от request.url: за прокси Render присылает внутренний адрес, и
   * вебхук пришёл бы на недоступный хост.
   */
  const callbackUrl = `${pageUrl('/api/payments/blockbee/callback')}?t=${encodeURIComponent(token)}`;

  try {
    const created = await createBlockbeeAddress({
      callbackUrl,
      ticker: blockbeeTicker(),
    });

    const amountUsd = usdToStable(sku.amount);
    const expiresAt = new Date(Date.now() + INTENT_TTL_MINUTES * 60_000).toISOString();

    // Интент нужен сверке, но его сбой не должен отменять показ адреса клиенту.
    try {
      await createPaymentIntent({
        token,
        accountId: account.id,
        planId: sku.id,
        coin: created.ticker,
        addressIn: created.addressIn,
        amountUsd,
        ttlMinutes: INTENT_TTL_MINUTES,
      });
    } catch (error) {
      console.warn(
        '[api/payments/blockbee/create] intent not stored:',
        error instanceof Error ? error.message : error,
        '— проверьте миграцию 017_payment_intents.sql',
      );
    }

    const labels = TICKER_LABELS[created.ticker];
    const response = NextResponse.json({
      ok: true,
      address: created.addressIn,
      coin: created.ticker,
      asset: labels.asset,
      network: labels.network,
      amountUsd,
      plan: sku.id,
      planTitle: sku.title,
      qr: await paymentQrDataUri(created.addressIn),
      expiresAt,
      // Подсказка клиенту: сколько минимум принимает провайдер в этой сети.
      minimumCoin: created.minimumTransactionCoin,
    });
    // Адрес одноразовый и привязан к сессии: кэшировать его нельзя.
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof BlockBeeError) {
      // Детали — в лог (уже без ключа), клиенту — понятное «попробуйте ещё раз».
      console.warn('[api/payments/blockbee/create] provider error:', error.status, error.message);

      /*
       * Отказ по неподтверждённому домену — не сбой провайдера, а наша
       * настройка: BlockBee принимает callback только на домене, который
       * подтверждён в его дашборде. Для клиента это то же «оплата недоступна»,
       * но админу нужно знать причину, иначе он будет искать проблему в ключе.
       * Уведомление шлём не чаще раза в час, чтобы серия попыток не забила чат.
       */
      if (isDomainVerificationError(error)) {
        if (Date.now() - lastDomainAlertAt > DOMAIN_ALERT_COOLDOWN_MS) {
          lastDomainAlertAt = Date.now();
          await notifyPaymentProblem('BlockBee: домен callback-URL не подтверждён', {
            домен: siteUrl,
            'как исправить':
              'Dashboard → Profile settings → Domains → Add, затем HTTPS-файл /.well-known/blockbee-verification.txt',
          });
        }

        return NextResponse.json(
          {
            ok: false,
            code: 'DOMAIN_NOT_VERIFIED',
            error: 'Приём криптоплатежей не настроен',
          },
          { status: 503 },
        );
      }

      return NextResponse.json(
        {
          ok: false,
          code: 'PROVIDER_ERROR',
          // Числовой статус провайдера — не секрет и сильно ускоряет разбор
          // инцидента: 401 — ключ, 503 — сервис недоступен, 0 — сеть.
          providerStatus: error.status,
          error: 'Платёжный провайдер не ответил. Попробуйте ещё раз.',
        },
        { status: 502 },
      );
    }

    console.error(
      '[api/payments/blockbee/create]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось создать счёт на оплату' },
      { status: 500 },
    );
  }
}
