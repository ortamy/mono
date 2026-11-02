import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import { activatePlan, notifyPaymentProblem, paymentNote } from '@/lib/payments/activate';
import { activateIntelligenceAddon } from '@/lib/payments/intelligence-activate';
import {
  blockbeeInfoSettled,
  fetchBlockbeePaymentInfo,
  isAcceptedTicker,
  parsePaymentToken,
  type BlockbeeTicker,
} from '@/lib/payments/blockbee';
import { closeIntent, listOpenIntents } from '@/lib/payments/intents';
import { isAmountSufficient } from '@/lib/payments/plans';
import { resolvePaymentSku } from '@/lib/payments/sku';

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

    const sku = resolvePaymentSku(claims.planId);
    if (!sku) {
      summary.skipped += 1;
      continue;
    }

    // Аддон мог подорожать после выставления счёта: сверяемся с суммой интента.
    const expectedUsd =
      sku.kind === 'addon' && intent.amountUsd > 0 ? intent.amountUsd : sku.amount;
    const received = Number.isFinite(settled.valueCoin) ? settled.valueCoin : Number.NaN;
    if (!isAmountSufficient(received, expectedUsd)) {
      await closeIntent(intent.id, 'underpaid').catch(() => undefined);
      summary.underpaid += 1;
      await notifyPaymentProblem('Сверка: недоплата, уровень не активирован', {
        tariff: `${sku.title} ($${expectedUsd})`,
        received: Number.isFinite(received) ? `$${Math.round(received * 100) / 100}` : 'неизвестно',
        'адрес оплаты': intent.addressIn,
        аккаунт: intent.accountId,
      });
      continue;
    }

    try {
      const result =
        sku.kind === 'addon'
          ? await activateIntelligenceAddon({
              accountId: claims.accountId,
              product: sku.product,
              provider: 'blockbee',
              providerPaymentId: intent.addressIn,
              amountUsd: expectedUsd,
              paidAt: new Date().toISOString(),
              note: paymentNote('blockbee', intent.addressIn),
              source: 'reconcile',
            })
          : await activatePlan({
              accountId: claims.accountId,
              planId: sku.id,
              provider: 'blockbee',
              providerPaymentId: intent.addressIn,
              amountUsd: sku.amount,
              paidAt: new Date().toISOString(),
              note: paymentNote('blockbee', intent.addressIn),
              source: 'reconcile',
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
