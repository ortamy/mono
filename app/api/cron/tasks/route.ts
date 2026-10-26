import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import { runDueTasks } from '@/lib/agents/runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * POST /api/cron/tasks — тик планировщика.
 *
 * Вызывается внешним cron (GitHub Actions) с заголовком x-cron-secret.
 * Секрет обязателен: без CRON_SECRET роут отвечает 503 (fail-closed), чтобы
 * случайно не открыть запуск задач всему интернету.
 *
 * Задачи выполняются последовательно: параллельный LLM-поток упёрся бы в
 * лимиты провайдера и лимит времени одной функции.
 */

function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left, 'utf8').digest();
  const b = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'Планировщик не настроен: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  try {
    const results = await runDueTasks(new Date());
    return NextResponse.json({ ok: true, started: results.length, results });
  } catch (error) {
    console.warn('[cron/tasks] failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: 'Планировщик упал' }, { status: 500 });
  }
}
