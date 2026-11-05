import { NextResponse, type NextRequest } from 'next/server';

import { logSystemEvent, listAdminActions } from '@/lib/admin/audit';
import { buildAdminOverview } from '@/lib/admin/overview';
import { daysUntilExpiry } from '@/lib/accounts/lifecycle';
import { listIntentsForAdmin, intentNeedsAttention } from '@/lib/payments/intents';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

/**
 * GET /api/cron/payments-dunning — напоминания о деньгах в Telegram.
 *
 * Зачем: с десятью клиентами никто не помнит, у кого кончилась оплата, а у кого
 * висит счёт. Метрики показывают состояние, но смотреть в админку каждый день
 * никто не будет — напоминание должно прийти само.
 *
 * Что проверяем:
 *   1. просроченные подписки (оплачено до в прошлом);
 *   2. истекающие в ближайшие EXPIRING_SOON_DAYS дней;
 *   3. открытые крипто-счета старше 24 часов (клиент начал платить и не
 *      закончил — часто это забытый перевод);
 *   4. недоплаты.
 *
 * Дедупликация — по журналу `admin_actions`: дайджест пишется событием
 * `payments_dunning` с датой Тбилиси в details, и повторный запуск в тот же день
 * молчит. Без этого cron раз в час превратился бы в спам (и в итоге его бы
 * отключили — вместе с полезными напоминаниями).
 *
 * Защита: `x-cron-secret` (fail-closed, как у /api/cron/tasks).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Сколько дней до конца периода считаем поводом напомнить. */
const EXPIRING_SOON_DAYS = 7;

/** Открытый счёт старше этого срока — повод напомнить. */
const STALE_INTENT_HOURS = 24;

const ACTION_NAME = 'payments_dunning';
const TIME_ZONE = 'Asia/Tbilisi';

function tbilisiDay(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

function dateLabel(iso: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export async function GET(request: NextRequest) {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret) {
    return NextResponse.json({ ok: false, error: 'CRON_SECRET не задан' }, { status: 503 });
  }
  if (request.headers.get('x-cron-secret') !== secret) {
    return NextResponse.json({ ok: false, error: 'Запрещено' }, { status: 403 });
  }

  const today = tbilisiDay();

  try {
    // Идемпотентность: уже отправляли сегодня — молчим. `force=1` оставляет
    // возможность прогнать вручную при проверке настройки.
    const force = request.nextUrl.searchParams.get('force') === '1';
    if (!force) {
      const actions = await listAdminActions(200).catch(() => []);
      const sentToday = actions.some(
        (action) => action.action === ACTION_NAME && action.details?.day === today,
      );
      if (sentToday) {
        return NextResponse.json({ ok: true, skipped: 'already-sent-today', day: today });
      }
    }

    const now = Date.now();
    const overview = await buildAdminOverview();
    const intents = await listIntentsForAdmin(200);
    // `listIntentsForAdmin` отдаёт доменную модель без имени клиента: подпись и
    // возраст счёта нужны только в сообщении, поэтому считаем их здесь, а не
    // тянем в стор ради одного письма.
    const accountById = new Map(overview.accounts.map((account) => [account.id, account]));
    // Гостевые AEO-счета приходят без accountId: показываем адрес счёта.
    const contactOf = (accountId: string | null, addressIn: string): string =>
      (accountId ? accountById.get(accountId)?.email : '') || addressIn;
    const ageMinutesOf = (createdAt: string): number => {
      const createdMs = Date.parse(createdAt);
      return Number.isFinite(createdMs) ? Math.max(0, Math.round((now - createdMs) / 60_000)) : 0;
    };

    const expired = overview.accounts.filter(
      (account) => account.plan !== 'free' && (daysUntilExpiry(account.paidUntil, now) ?? 0) < 0,
    );
    const expiring = overview.accounts.filter((account) => {
      if (account.plan === 'free') return false;
      const days = daysUntilExpiry(account.paidUntil, now);
      return days !== null && days >= 0 && days <= EXPIRING_SOON_DAYS;
    });
    const staleIntents = intents.filter((intent) => {
      if (intent.status !== 'open') return false;
      const createdMs = Date.parse(intent.createdAt);
      return Number.isFinite(createdMs) && now - createdMs >= STALE_INTENT_HOURS * 60 * 60 * 1000;
    });
    const underpaid = intents.filter((intent) => intentNeedsAttention(intent, now) && intent.status === 'underpaid');

    const total = expired.length + expiring.length + staleIntents.length + underpaid.length;
    if (total === 0) {
      // Тоже пишем событие: иначе при первом же сбое нельзя будет отличить
      // «нечего напоминать» от «cron не запускался».
      await logSystemEvent({
        actor: 'system:cron',
        action: ACTION_NAME,
        entityType: 'system',
        entityId: 'payments-dunning',
        details: { day: today, total: 0 },
      }).catch(() => undefined);
      return NextResponse.json({ ok: true, total: 0, day: today });
    }

    const lines = ['<b>Деньги: требует внимания</b>', ''];

    if (expired.length > 0) {
      lines.push(`<b>Просрочено: ${expired.length}</b>`);
      for (const account of expired.slice(0, 10)) {
        const days = Math.abs(daysUntilExpiry(account.paidUntil, now) ?? 0);
        lines.push(
          `· ${escapeHtml(account.clinicName || account.email)} — ${escapeHtml(dateLabel(account.paidUntil))} (${days} дн. назад)`,
        );
      }
      lines.push('');
    }

    if (expiring.length > 0) {
      lines.push(`<b>Истекает в ${EXPIRING_SOON_DAYS} дней: ${expiring.length}</b>`);
      for (const account of expiring.slice(0, 10)) {
        const days = daysUntilExpiry(account.paidUntil, now) ?? 0;
        lines.push(
          `· ${escapeHtml(account.clinicName || account.email)} — ${escapeHtml(dateLabel(account.paidUntil))} (через ${days} дн.)`,
        );
      }
      lines.push('');
    }

    if (staleIntents.length > 0) {
      lines.push(`<b>Счёт не оплачен &gt; ${STALE_INTENT_HOURS} ч: ${staleIntents.length}</b>`);
      for (const intent of staleIntents.slice(0, 10)) {
        lines.push(
          `· ${escapeHtml(contactOf(intent.accountId, intent.addressIn))} — $${intent.amountUsd} (${ageMinutesOf(intent.createdAt)} мин)`,
        );
      }
      lines.push('');
    }

    if (underpaid.length > 0) {
      lines.push(`<b>Недоплата: ${underpaid.length}</b>`);
      for (const intent of underpaid.slice(0, 10)) {
        lines.push(`· ${escapeHtml(contactOf(intent.accountId, intent.addressIn))} — ждали $${intent.amountUsd}`);
      }
      lines.push('');
    }

    lines.push('Открыть: /admin/payments');

    const telegram = await sendTelegram(lines.join('\n'));

    await logSystemEvent({
      actor: 'system:cron',
      action: ACTION_NAME,
      entityType: 'system',
      entityId: 'payments-dunning',
      details: {
        day: today,
        total,
        expired: expired.length,
        expiring: expiring.length,
        staleIntents: staleIntents.length,
        underpaid: underpaid.length,
        telegramOk: telegram.ok,
      },
    }).catch(() => undefined);

    return NextResponse.json({
      ok: true,
      day: today,
      total,
      expired: expired.length,
      expiring: expiring.length,
      staleIntents: staleIntents.length,
      underpaid: underpaid.length,
      telegram,
    });
  } catch (error) {
    console.error('[api/cron/payments-dunning]', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Не удалось собрать напоминания' }, { status: 500 });
  }
}
