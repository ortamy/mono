import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { AeoStorageError, getAeoHistory } from '@/lib/admin/aeo/reports';
import { aeoOriginKey } from '@/lib/admin/aeo/types';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/aeo-agent/history?origin=clinic.ge — тренд балла по сайту.
 *
 * Отдаёт завершённые прогоны за последние 30 дней по возрастанию даты:
 * `[{ date: 'YYYY-MM-DD', score: number }]`. Один день — одна точка (повторный
 * аудит в тот же день заменяет предыдущую), иначе график дублировал бы подписи.
 *
 * Страховка на клиенте: если точек меньше двух, спарклайн не рисуется —
 * «тренд» из одной точки был бы линией в пустоту.
 *
 * Статический сегмент `history` стоит рядом с динамическим `[id]`: Next отдаёт
 * приоритет статическому, поэтому `GET /api/aeo-agent/history` никогда не
 * попадёт в «получить отчёт по id».
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Поллинг тренда — редкий; 60 запросов в минуту с запасом на переключение табов. */
const HISTORY_RATE_LIMIT = { windowMs: 60_000, max: 60 };

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return json({ ok: false, code: 'UNAUTHORIZED', error: 'Требуется вход в админку' }, 401);
  }

  const limit = await checkRateLimit(`aeo:history:${actor}`, HISTORY_RATE_LIMIT);
  if (limit.limited) {
    const response = json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком много запросов истории' },
      429,
    );
    response.headers.set('retry-after', String(limit.retryAfter));
    return response;
  }

  // `origin` нормализуем тем же ключом, что и запись: иначе `https://www.clinic.ge`
  // из URL не найдёт строки, сохранённые как `clinic.ge`.
  const origin = aeoOriginKey(request.nextUrl.searchParams.get('origin') ?? '');
  if (!origin) {
    return json({ ok: false, code: 'BAD_ORIGIN', error: 'Укажите адрес сайта' }, 400);
  }

  try {
    const points = await getAeoHistory(origin);
    return json({ ok: true, origin, points });
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/aeo-agent/history] storage:', error.message);
      return json(
        {
          ok: false,
          code:
            error.code === 'migration_required'
              ? 'MIGRATION_REQUIRED'
              : error.code === 'unconfigured'
                ? 'SUPABASE_NOT_CONFIGURED'
                : 'STORAGE_ERROR',
          error:
            error.code === 'migration_required'
              ? 'Таблица отчётов не создана — выполните миграцию 101'
              : 'Хранилище отчётов недоступно',
        },
        error.code === 'query_failed' ? 500 : 503,
      );
    }

    console.error('[api/aeo-agent/history]', error instanceof Error ? error.message : error);
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось прочитать историю' }, 500);
  }
}
