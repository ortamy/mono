import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

import { SITE_ANALYTICS_RETENTION_DAYS } from '@/lib/site-analytics';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * POST /api/cron/analytics-retention — чистка журнала просмотров сайта.
 *
 * Зачем: `site_analytics` (миграция 059) растёт линейно по трафику. Индекс и
 * узкие строки держат её маленькой, но без удаления старых строк таблица растёт
 * вечно, а «топ-5 источников за 30 дней» от старых данных не улучшается.
 * Храним SITE_ANALYTICS_RETENTION_DAYS (180 дней) — этого хватает и для
 * годового сравнения «месяц к месяцу».
 *
 * Защита как у остальных cron-роутов проекта: mandatory CRON_SECRET, сравнение
 * через timingSafeEqual, без секрета 503 (fail-closed). Вызывается из
 * .github/workflows/analytics-retention.yml раз в сутки.
 *
 * Если Supabase или миграция недоступны — отвечаем 200 со `skipped: true`:
 * cron не должен краснеть из-за того, что таблицы ещё нет (её отсутствие
 * видно в баннере миграций админки).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

const MISSING_TABLE_RE = /42P01|does not exist|Could not find the table|schema cache/i;

function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left, 'utf8').digest();
  const b = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'Чистка не настроена: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  const cutoff = new Date(Date.now() - SITE_ANALYTICS_RETENTION_DAYS * DAY_MS).toISOString();
  const responseHeaders = { 'cache-control': 'no-store' };

  try {
    if (!(await isSupabaseReady())) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: 'Supabase недоступен — чистить нечего', cutoff },
        { headers: responseHeaders },
      );
    }

    const client = serviceClient();
    if (!client) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: 'Supabase не настроен', cutoff },
        { headers: responseHeaders },
      );
    }

    // count: 'exact' — чтобы в ответе было видно, сколько строк реально ушло.
    // Удаление по created_at опирается на site_analytics_created_at_idx.
    const { error, count } = await client
      .from('site_analytics')
      .delete({ count: 'exact' })
      .lt('created_at', cutoff);

    if (error) {
      if (MISSING_TABLE_RE.test(error.message)) {
        return NextResponse.json(
          {
            ok: true,
            skipped: true,
            reason: 'Таблица site_analytics не создана — выполните миграцию 059',
            cutoff,
          },
          { headers: responseHeaders },
        );
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        ok: true,
        deleted: count ?? 0,
        cutoff,
        retentionDays: SITE_ANALYTICS_RETENTION_DAYS,
      },
      { headers: responseHeaders },
    );
  } catch (error) {
    console.warn(
      '[cron/analytics-retention] failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Чистка не удалась' }, { status: 500 });
  }
}
