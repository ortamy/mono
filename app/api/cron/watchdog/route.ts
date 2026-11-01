import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import { buildWatchdogStatus, markWatchdogSent, watchdogAlreadySentToday } from '@/lib/admin/watchdog';
import { sendTelegram } from '@/lib/telegram';
import { tbilisiDateKey } from '@/lib/widget-metrics';

/**
 * POST /api/cron/watchdog — ежедневный алерт «система жива» в Telegram.
 *
 * Вызывается внешним cron (GitHub Actions, `.github/workflows/watchdog.yml`)
 * с заголовком `x-cron-secret`. Секрет обязателен: без него роут ответил бы
 * 503 (fail-closed), иначе любой желающий смог бы дёргать чат админа.
 *
 * Алерт уходит напрямую (`sendTelegram`), а не черновиком в Action Queue:
 * очередь — это HITL-канал «человек одобряет сообщение наружу», а сообщение о
 * простое системы некому одобрять. Факт отправки пишется в аудит действием
 * `watchdog_alert`, и он же закрывает день от повторной отправки.
 *
 * Тело запроса: `{ "force": true }` игнорирует дневную идемпотентность (ручной
 * прогон из Actions после правки порогов). Пустое тело — обычный режим.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left, 'utf8').digest();
  const b = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'Watchdog не настроен: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  // Тело необязательно: `curl --data '{}'` из workflow и ручной вызов без тела
  // должны вести себя одинаково.
  const body = (await request.json().catch(() => null)) as { force?: unknown } | null;
  const force = body?.force === true;
  const now = new Date();
  const dateKey = tbilisiDateKey(now);

  try {
    if (!force && (await watchdogAlreadySentToday(dateKey))) {
      return NextResponse.json({ ok: true, skipped: 'already-sent', date: dateKey });
    }

    const watchdog = await buildWatchdogStatus(now);
    const sent = await sendTelegram(watchdog.message);

    if (!sent.ok) {
      // День не помечаем: следующий запуск попробует отправить снова. Иначе
      // ошибка Telegram означала бы «алерта не было и не будет».
      console.warn('[cron/watchdog] telegram failed:', sent.error);
      return NextResponse.json(
        { ok: false, error: sent.error ?? 'telegram failed', date: dateKey },
        { status: 502 },
      );
    }

    await markWatchdogSent(watchdog);

    return NextResponse.json({
      ok: true,
      date: dateKey,
      status: watchdog.status,
      items: watchdog.items.map((item) => ({ id: item.id, severity: item.severity })),
      warnings: watchdog.warnings,
      messageId: sent.messageId ?? null,
    });
  } catch (error) {
    console.warn(
      '[cron/watchdog] failed:',
      error instanceof Error ? error.message.slice(0, 240) : error,
    );
    return NextResponse.json({ ok: false, error: 'Watchdog упал' }, { status: 500 });
  }
}
