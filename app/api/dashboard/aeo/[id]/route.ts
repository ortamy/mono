import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { AeoStorageError, getAeoReportForAccount } from '@/lib/admin/aeo/reports';

/**
 * GET /api/dashboard/aeo/[id] — оплаченный отчёт для клиента.
 *
 * Доступ строго по владельцу: `account_id` берётся из сессии и передаётся в
 * запрос к БД. Чужой или несуществующий id — 404, а не 403: клиент не должен
 * узнавать, существует ли чужой отчёт.
 *
 * Наружу отдаётся только `clientReport`. `techReport` (сырые ответы LLM),
 * FinOps, `createdBy` и внутренние ошибки остаются в админке.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Params) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ ok: false, error: 'Отчёт не найден' }, { status: 404 });
  }

  try {
    const report = await getAeoReportForAccount(id, account.id);
    if (!report) {
      return NextResponse.json({ ok: false, error: 'Отчёт не найден' }, { status: 404 });
    }

    const base = {
      ok: true as const,
      report: {
        id: report.id,
        status: report.status,
        progress: report.progress,
        siteOrigin: report.siteOrigin,
        clientLabel: report.clientLabel,
        score: report.score,
        band: report.band,
        completedAt: report.completedAt,
        // Пока прогон не завершён, отчёта нет: UI показывает прогресс.
        clientReport: report.status === 'completed' ? report.clientReport : null,
      },
    };

    const response = NextResponse.json(base);
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/dashboard/aeo/[id]] storage:', error.message);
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
      '[api/dashboard/aeo/[id]]',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать отчёт' },
      { status: 500 },
    );
  }
}
