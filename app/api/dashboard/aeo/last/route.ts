import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import {
  AeoStorageError,
  getLatestCompletedAeoReportForAccount,
} from '@/lib/admin/aeo/reports';

/**
 * GET /api/dashboard/aeo/last — последний готовый отчёт аккаунта.
 *
 * Лёгкий контракт для карточки AEO в «Моих агентах»: если отчёт уже есть,
 * кнопка «Оставить заявку» заменяется на «Открыть последний отчёт». Полный
 * список/история здесь не нужны — только id, сайт и дата завершения.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const report = await getLatestCompletedAeoReportForAccount(account.id);
    const response = NextResponse.json({
      ok: true,
      lastReport: report
        ? {
            id: report.id,
            siteOrigin: report.siteOrigin,
            completedAt: report.completedAt,
            // Карточка «Мои агенты» сравнивает профиль с товаром: у аккаунта
            // может быть несколько разовых аудитов, и «Открыть» не должен
            // вести на отчёт другого продукта.
            profile: report.profile,
          }
        : null,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/dashboard/aeo/last] storage:', error.message);
      return NextResponse.json(
        {
          ok: false,
          error:
            error.code === 'migration_required'
              ? 'Хранилище отчётов ещё не готово'
              : 'Хранилище отчётов недоступно',
        },
        { status: 503 },
      );
    }

    console.error(
      '[api/dashboard/aeo/last]',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать отчёты' },
      { status: 500 },
    );
  }
}
