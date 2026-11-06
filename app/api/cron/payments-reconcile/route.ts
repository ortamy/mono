import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import { generateCompetitorReport } from '@/lib/competitor/scan';
import { notifyPaymentProblem, paymentNote } from '@/lib/payments/activate';
import {
  blockbeeInfoSettled,
  fetchBlockbeePaymentInfo,
  isAcceptedTicker,
  parsePaymentToken,
  type BlockbeeTicker,
} from '@/lib/payments/blockbee';
import {
  expectedUsdForSku,
  fulfillPaidSku,
  resolveSkuForClaims,
} from '@/lib/payments/fulfill';
import { closeIntent, listOpenIntents } from '@/lib/payments/intents';
import { settleGuestCheckout } from '@/lib/payments/checkout';
import { notifyCheckoutPaid, notifyCheckoutUnderpaid } from '@/lib/payments/checkout-notify';
import { deliverPaidEmail } from '@/lib/email/deliver-paid';
import { isAeoServicePlanId } from '@/lib/payments/service-plans';
import { isAmountSufficient } from '@/lib/payments/plans';

/**
 * POST/GET /api/cron/payments-reconcile — сверка «висящих» счетов.
 *
 * Зачем нужна, если есть вебхуки: вебхук — единственный сигнал, который может
 * не дойти. Render засыпает на free-плане, деплой перезапускает инстанс, сеть
 * провайдера даёт таймаут — деньги при этом уже на кошельке, а тариф не включён.
 * Клиент видит «оплата не прошла» и пишет в поддержку. Эта сверка закрывает
 * сценарий: берём счета старше десяти минут, спрашиваем провайдера и включаем
 * тариф сами.
 *
 * Секрет обязателен (fail-closed), как у планировщика задач: иначе любой мог бы
 * дёргать сверку и нагружать API блокчейна.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Счета моложе этого возраста не трогаем: вебхук ещё в пути. */
const MIN_AGE_MS = 10 * 60 * 1000;

/** Сколько счетов разбираем за прогон: один вызов cron не должен идти минутами. */
const BATCH = 25;

function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left, 'utf8').digest();
  const b = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(a, b);
}

interface ReconcileSummary {
  scanned: number;
  activated: number;
  duplicates: number;
  underpaid: number;
  expired: number;
  pending: number;
  skipped: number;
}

async function handle(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'Сверка не настроена: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  const summary: ReconcileSummary = {
    scanned: 0,
    activated: 0,
    duplicates: 0,
    underpaid: 0,
    expired: 0,
    pending: 0,
    skipped: 0,
  };

  let intents;
  try {
    intents = await listOpenIntents(new Date(Date.now() - MIN_AGE_MS), BATCH);
  } catch (error) {
    console.error('[cron/payments-reconcile]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать счета' }, { status: 500 });
  }

  const now = Date.now();

  for (const intent of intents) {
    summary.scanned += 1;

    const claims = parsePaymentToken(intent.token);
    if (!claims) {
      // Токен просрочен (24 ч) или секрет сменили: такой счёт уже не активировать.
      await closeIntent(intent.id, 'expired').catch(() => undefined);
      summary.expired += 1;
      continue;
    }

    // Тикер пришёл от провайдера при создании счёта; принимаем только белый список.
    if (!isAcceptedTicker(intent.coin)) {
      summary.skipped += 1;
      continue;
    }

    const info = await fetchBlockbeePaymentInfo({
      addressIn: intent.addressIn,
      ticker: intent.coin as BlockbeeTicker,
    });
    const settled = blockbeeInfoSettled(info);

    if (!settled.settled) {
      // Провайдер либо молчит, либо говорит «ещё не подтверждено». Ждём: счёт
      // истечёт сам, а закрывать его здесь нечем.
      if (Date.parse(intent.expiresAt) < now) {
        await closeIntent(intent.id, 'expired').catch(() => undefined);
        summary.expired += 1;
      } else {
        summary.pending += 1;
      }
      continue;
    }

    const sku = await resolveSkuForClaims(claims, intent);
    if (!sku) {
      summary.skipped += 1;
      continue;
    }

    /*
     * Гостевой AEO-счёт: статус живёт в `aeo_checkout_sessions`, аккаунта нет.
     * Единственная точка — settleGuestCheckout, та же, что у вебхука.
     */
    if (sku.kind === 'service') {
      const servicePlanId = claims.planId;
      const sessionId = claims.checkoutId ?? intent.checkoutId ?? null;
      const received = Number.isFinite(settled.valueCoin) ? settled.valueCoin : Number.NaN;

      if (!isAeoServicePlanId(servicePlanId) || !sessionId || !Number.isFinite(received)) {
        summary.skipped += 1;
        continue;
      }

      try {
        const settlement = await settleGuestCheckout({
          sessionId,
          planId: servicePlanId,
          addressIn: intent.addressIn,
          receivedUsd: received,
          providerPaymentId: intent.addressIn,
          paidAt: new Date().toISOString(),
        });

        if (settlement.result === 'paid') {
          await closeIntent(intent.id, 'paid').catch(() => undefined);
          summary.activated += 1;
          await notifyCheckoutPaid({
            session: settlement.session,
            receivedUsd: received,
            late: settlement.late,
            source: 'reconcile',
          });
          // Сверка — фон, после вебхука: отправляем сразу, а не ждём свипа.
          await deliverPaidEmail(settlement.session.id).catch((error: unknown) => {
            console.warn(
              '[cron/payments-reconcile] email delivery failed:',
              error instanceof Error ? error.message : error,
            );
          });
          // Конкурентный скан тоже не должен теряться: вебхук мог не дойти, а
          // cron — последний шанс, что клиент получит оплаченное сравнение.
          if (settlement.session.planId === 'aeo_competitor') {
            await generateCompetitorReport(settlement.session.id).catch((error: unknown) => {
              console.warn(
                '[cron/payments-reconcile] competitor scan failed:',
                error instanceof Error ? error.message : error,
              );
            });
          }
        } else if (settlement.result === 'underpaid') {
          await closeIntent(intent.id, 'underpaid').catch(() => undefined);
          summary.underpaid += 1;
          await notifyCheckoutUnderpaid({
            session: settlement.session,
            receivedUsd: received,
            source: 'reconcile',
          });
        } else if (settlement.result === 'duplicate') {
          summary.duplicates += 1;
        } else {
          summary.skipped += 1;
        }
      } catch (error) {
        console.warn(
          '[cron/payments-reconcile] guest settlement failed:',
          error instanceof Error ? error.message : error,
        );
        summary.skipped += 1;
      }

      continue;
    }

    // Аддон/агент мог подорожать после выставления счёта: сверяемся с суммой интента.
    const expectedUsd = expectedUsdForSku(sku, intent, claims.amountUsd);
    const received = Number.isFinite(settled.valueCoin) ? settled.valueCoin : Number.NaN;
    if (!isAmountSufficient(received, expectedUsd)) {
      await closeIntent(intent.id, 'underpaid').catch(() => undefined);
      summary.underpaid += 1;
      await notifyPaymentProblem('Сверка: недоплата, уровень не активирован', {
        tariff: `${sku.title} ($${expectedUsd})`,
        received: Number.isFinite(received) ? `$${Math.round(received * 100) / 100}` : 'неизвестно',
        'адрес оплаты': intent.addressIn,
        аккаунт: intent.accountId ?? 'гость',
      });
      continue;
    }

    if (!claims.accountId) {
      summary.skipped += 1;
      continue;
    }
    const accountId = claims.accountId;

    try {
      const result = await fulfillPaidSku({
        sku,
        accountId,
        orderId: claims.orderId,
        note: paymentNote('blockbee', intent.addressIn),
        provider: 'blockbee',
        providerPaymentId: intent.addressIn,
        amountUsd: expectedUsd,
        paidAt: new Date().toISOString(),
        source: 'reconcile',
        paymentIntentId: intent.id,
      });

      await closeIntent(intent.id, 'paid').catch(() => undefined);
      if (result.status === 'duplicate') summary.duplicates += 1;
      else summary.activated += 1;
    } catch (error) {
      // Один сбойный счёт не должен останавливать остальные.
      console.warn(
        '[cron/payments-reconcile] activation failed:',
        error instanceof Error ? error.message : error,
      );
      summary.skipped += 1;
    }
  }

  return NextResponse.json({ ok: true, ...summary });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
