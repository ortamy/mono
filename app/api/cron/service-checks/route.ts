import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import {
  runServiceChecks,
  storeServiceChecks,
  summarizeServiceChecks,
} from '@/lib/admin/service-checks';

/**
 * POST /api/cron/service-checks — независимые пробы x402-контура.
 *
 * Что проверяем: paid API (ожидаем 402, а не 200), health, openapi.json и
 * файл верификации 402index. Пробы без денег и без секретов, поэтому их можно
 * гонять каждые 5–15 минут.
 *
 * Зачем: успешный платёж — это и спрос, и доступность. Если считать uptime по
 * платежам, падение спроса выглядит как «нормальный аптайм», а падение API —
 * как «агенты не приходят». Только независимая проба разделяет эти состояния.
 *
 * Вызывается внешним cron (GitHub Actions) с заголовком `x-cron-secret`.
 * Без `CRON_SECRET` — 503 (fail-closed), как у watchdog.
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
      { ok: false, error: 'Пробы не настроены: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  try {
    const rows = await runServiceChecks();
    const stored = await storeServiceChecks(rows);
    const summary = summarizeServiceChecks(
      rows.map((row) => ({ ...row, checked_at: row.checked_at })),
    );

    // Если таблицу не создали — это не 500: пробы уже выполнены, и ответ
    // честно говорит, что история не сохранена.
    return NextResponse.json({
      ok: true,
      stored: stored.stored,
      storeError: stored.error,
      availabilityPct: summary.availabilityPct,
      checks: rows.map((row) => ({
        target: row.target,
        ok: row.ok,
        status: row.status_code,
        latencyMs: row.latency_ms,
        error: row.error,
      })),
    });
  } catch (error) {
    console.warn(
      '[cron/service-checks] failed:',
      error instanceof Error ? error.message.slice(0, 240) : error,
    );
    return NextResponse.json({ ok: false, error: 'Пробы упали' }, { status: 500 });
  }
}
