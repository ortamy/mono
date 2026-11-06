import { NextResponse, after, type NextRequest } from 'next/server';

import { generateCompetitorReport } from '@/lib/competitor/scan';
import {
  COMPETITOR_SCAN_MAX_ATTEMPTS,
  CompetitorStorageError,
  ensureCompetitorReport,
  findCompetitorReportByCheckout,
  isScanClaimable,
} from '@/lib/competitor/reports';
import type { CompetitorReport } from '@/lib/competitor/types';
import {
  CheckoutStorageError,
  findCheckoutByPublicToken,
  hashCheckoutToken,
} from '@/lib/payments/checkout';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * GET /api/competitor-report?t=<checkoutToken> — статус и результат сравнения.
 *
 * Доступ — по публичному токену чекаута (тот же, что у `/api/payments/checkout/status`):
 * сырой токен видит только браузер покупателя, в БД лежит хеш.
 *
 * Роут — ещё и ремонтный путь. Скан ставится в фон из вебхука через `after()`,
 * но процесс мог умереть до его выполнения. Строка отчёта живёт в БД, поэтому
 * поллинг может безопасно перехватить `pending`/протухший `running`
 * (`generateCompetitorReport` делает атомарный claim). Скан при этом не
 * выполняется внутри запроса — он снова уходит в `after()`, чтобы поллинг не
 * висел 8 секунд.
 *
 * Ответ отдаёт только баллы и заготовленное сравнение: ни email, ни сырых
 * ошибок сканера здесь не должно быть.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Поллинг раз в 3 секунды = 20 запросов/мин; 120 — запас на ретраи. */
const REPORT_RATE_LIMIT = { windowMs: 60_000, max: 120 };

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function reportPayload(report: CompetitorReport) {
  const completed = report.scanStatus === 'completed';
  return {
    ok: true,
    scanStatus: report.scanStatus,
    competitorUrl: report.competitorUrl,
    competitorScore: report.competitorScore,
    userScore: report.userScore,
    comparison: completed ? report.comparisonData : null,
    createdAt: report.createdAt,
    completedAt: report.completedAt,
    // Код, а не текст: формулировку выбирает словарь локали.
    code: report.scanStatus === 'failed' ? 'SCAN_FAILED' : undefined,
  };
}

/**
 * Поставить скан в фон, если он «завис» или ещё не запускался.
 * Ошибка планирования не должна ломать чтение статуса.
 */
function scheduleScanRepair(checkoutId: string, report: CompetitorReport | null): void {
  if (report && !isScanClaimable(report, new Date(), COMPETITOR_SCAN_MAX_ATTEMPTS)) return;

  try {
    after(async () => {
      await generateCompetitorReport(checkoutId).catch((error: unknown) => {
        console.warn(
          '[api/competitor-report] scan repair failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/competitor-report] scan not scheduled:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function GET(request: NextRequest) {
  const token = (request.nextUrl.searchParams.get('t') || '').trim();
  if (token.length < 20 || token.length > 200) {
    return json({ ok: false, code: 'BAD_TOKEN', error: 'Некорректный токен счёта' }, 400);
  }

  const tokenLimit = await checkRateLimit(
    `competitor:report:${hashCheckoutToken(token)}`,
    REPORT_RATE_LIMIT,
  );
  if (tokenLimit.limited) {
    return json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком много запросов статуса' },
      429,
    );
  }

  try {
    const session = await findCheckoutByPublicToken(token);
    // Не различаем «нет такого» и «токен чужой»: 404 на оба случая.
    if (!session) {
      return json({ ok: false, code: 'NOT_FOUND', error: 'Счёт не найден' }, 404);
    }

    if (session.planId !== 'aeo_competitor') {
      return json(
        { ok: false, code: 'WRONG_PLAN', error: 'В этом счёте нет сравнения с конкурентом' },
        400,
      );
    }

    if (session.status === 'underpaid') {
      return json(
        {
          ok: false,
          code: 'UNDERPAID',
          error: 'Оплата неполная — сравнение не запускалось',
          sessionStatus: session.status,
        },
        409,
      );
    }

    if (session.status !== 'paid') {
      return json(
        {
          ok: false,
          code: 'NOT_PAID',
          error: 'Счёт не оплачен',
          sessionStatus: session.status,
        },
        409,
      );
    }

    let report = await findCompetitorReportByCheckout(session.id);

    if (!report) {
      // Сессия без адреса конкурента — битая заявка: сканировать нечего.
      if (!session.competitorUrl) {
        return json(
          { ok: false, code: 'MISSING_CONTEXT', error: 'В счёте не указан сайт конкурента' },
          409,
        );
      }
      // Вебхук мог ещё не выполнить `after()` — создаём строку сами. Это
      // идемпотентный create-if-absent, дубль исключён UNIQUE-констрейнтом.
      report = await ensureCompetitorReport({
        checkoutId: session.id,
        competitorUrl: session.competitorUrl,
        auditSessionId: session.auditSessionId,
        auditUrl: session.auditUrl,
        userScore: session.auditScore,
      });
    }

    if (report.scanStatus !== 'completed') {
      scheduleScanRepair(session.id, report);
    }

    return json(reportPayload(report));
  } catch (error) {
    if (error instanceof CheckoutStorageError || error instanceof CompetitorStorageError) {
      console.error('[api/competitor-report] storage:', error.message);
      return json(
        { ok: false, code: 'STORAGE_NOT_READY', error: 'Статус временно недоступен' },
        503,
      );
    }

    console.error(
      '[api/competitor-report]',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось прочитать статус' }, 500);
  }
}
