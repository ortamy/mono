import { NextResponse, after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { AeoStorageError, createAeoReport } from '@/lib/admin/aeo/reports';
import { runAeoAgent } from '@/lib/admin/aeo/run';
import { AEO_MAX_COMPETITORS, aeoOriginKey } from '@/lib/admin/aeo/types';
import { assertFetchableUrl, IntegrationUrlError } from '@/lib/integrations/url';
import { normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/aeo-agent/run — запуск полного аудита из карточки агента.
 *
 * Роут только создаёт строку и уходит: сам прогон живёт в `after()`, потому что
 * это 4–8 сетевых запросов (сайт, до трёх конкурентов, проба LLM) и держать на
 * них HTTP-ответ нельзя. Прогресс клиент читает из `/api/aeo-agent/[id]`.
 *
 * Идемпотентность: второй POST по тому же сайту не запускает второй скан и не
 * жжёт токены — `createAeoReport` возвращает активную строку, роут отдаёт 409 с
 * её `reportId`. Держит это уникальный частичный индекс из миграции 101.
 *
 * Цены и допущения здесь не принимаются: деньги в отчёте — модель с
 * допущениями по умолчанию, а UI может пересчитать их на клиенте (допущения
 * лежат в `impact.assumptions`), не перезапуская скан.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Прогон дорогой: 6 запусков в минуту на админа — с запасом на повторный клик. */
const RUN_RATE_LIMIT = { windowMs: 60_000, max: 6 };

/** Тело — три коротких строки; больше килобайта сюда не должно прилетать. */
const MAX_BODY_BYTES = 4_096;

const bodySchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Слишком длинный адрес'),
  clientLabel: z.string().trim().max(120, 'Слишком длинное название клиента').optional(),
  competitors: z
    .array(z.string().trim().min(3, 'Укажите адрес конкурента').max(500, 'Слишком длинный адрес'))
    .max(AEO_MAX_COMPETITORS, `Не больше ${AEO_MAX_COMPETITORS} конкурентов`)
    .optional(),
});

function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

function storageStatus(error: AeoStorageError): number {
  if (error.code === 'invalid_input') return 400;
  if (error.code === 'unconfigured' || error.code === 'migration_required') return 503;
  return 500;
}

/**
 * Планировщик не должен ломать ответ: если `after()` не поставился (например,
 * роут вызван вне request scope в тесте), строка останется `pending`, и её
 * подберёт GET-поллинг — `runAeoAgent` атомарно занимает строку.
 */
function scheduleRun(reportId: string): void {
  try {
    after(async () => {
      await runAeoAgent(reportId).catch((error: unknown) => {
        console.warn(
          '[api/aeo-agent/run] background run failed:',
          error instanceof Error ? error.message : error,
        );
      });
    });
  } catch (error) {
    console.warn(
      '[api/aeo-agent/run] run not scheduled, polling will repair:',
      error instanceof Error ? error.message : error,
    );
  }
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return json({ ok: false, code: 'UNAUTHORIZED', error: 'Требуется вход в админку' }, 401);
  }

  const limit = await checkRateLimit(`aeo:run:${actor}`, RUN_RATE_LIMIT);
  if (limit.limited) {
    const response = json(
      { ok: false, code: 'RATE_LIMITED', error: 'Слишком часто: дождитесь окончания прогона' },
      429,
    );
    response.headers.set('retry-after', String(limit.retryAfter));
    return response;
  }

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return json({ ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Слишком большое тело запроса' }, 413);
  }

  // Заголовку `content-length` верить нельзя (chunked или подделан), поэтому
  // реальный размер проверяем по прочитанному телу. Тело маленькое: 3 строки.
  const rawBody = await request.text().catch(() => null);
  if (rawBody === null) {
    return json({ ok: false, code: 'BAD_REQUEST', error: 'Не удалось прочитать тело запроса' }, 400);
  }
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json({ ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Слишком большое тело запроса' }, 413);
  }

  let body: unknown = null;
  try {
    body = rawBody.length > 0 ? JSON.parse(rawBody) : null;
  } catch {
    body = null;
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        ok: false,
        code: 'BAD_REQUEST',
        error: parsed.error.issues[0]?.message ?? 'Некорректные данные',
      },
      400,
    );
  }

  let siteUrl: string;
  try {
    siteUrl = normalizeAuditUrl(parsed.data.url);
    // Та же политика, что у сканера (`lib/integrations/url`): только http(s),
    // без приватных адресов. Иначе админ-роут стал бы SSRF-прокси, а ошибка
    // всплыла бы через минуту в статусе прогона.
    await assertFetchableUrl(siteUrl);
  } catch (error) {
    const message =
      error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес сайта';
    return json({ ok: false, code: 'BAD_URL', error: message }, 400);
  }

  // Конкурентов нормализуем здесь, а не в фоне: битый адрес должен вернуться
  // админу сразу, а не всплыть через минуту в статусе прогона.
  const siteOrigin = aeoOriginKey(siteUrl);
  const competitorUrls: string[] = [];
  const seen = new Set<string>([siteOrigin]);

  for (const raw of parsed.data.competitors ?? []) {
    let normalized: string;
    try {
      normalized = normalizeAuditUrl(raw);
      await assertFetchableUrl(normalized);
    } catch (error) {
      const message =
        error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес конкурента';
      return json({ ok: false, code: 'BAD_COMPETITOR_URL', error: message }, 400);
    }

    const origin = aeoOriginKey(normalized);
    if (!origin || seen.has(origin)) continue; // свой сайт и дубли конкурентов не нужны
    seen.add(origin);
    competitorUrls.push(normalized);
  }

  try {
    const { report, deduped } = await createAeoReport({
      siteUrl,
      siteOrigin,
      clientLabel: parsed.data.clientLabel ?? '',
      competitorUrls,
      createdBy: actor,
    });

    if (deduped) {
      return json(
        {
          ok: false,
          code: 'RUN_IN_PROGRESS',
          error: 'Прогон по этому сайту уже идёт',
          reportId: report.id,
          status: report.status,
          progress: report.progress,
        },
        409,
      );
    }

    scheduleRun(report.id);

    void logAdminAction({
      actor,
      action: 'aeo_report_started',
      entityType: 'aeo_report',
      entityId: report.id,
      details: {
        siteOrigin,
        competitors: competitorUrls.length,
      },
    });

    return json(
      {
        ok: true,
        reportId: report.id,
        status: report.status,
        progress: report.progress,
        siteUrl: report.siteUrl,
        siteOrigin: report.siteOrigin,
        competitorUrls: report.competitorUrls,
        createdAt: report.createdAt,
      },
      201,
    );
  } catch (error) {
    if (error instanceof AeoStorageError) {
      console.error('[api/aeo-agent/run] storage:', error.message);
      return json(
        {
          ok: false,
          code:
            error.code === 'unconfigured'
              ? 'SUPABASE_NOT_CONFIGURED'
              : error.code === 'migration_required'
                ? 'MIGRATION_REQUIRED'
                : 'STORAGE_ERROR',
          error:
            error.code === 'migration_required'
              ? 'Таблица отчётов не создана — выполните миграцию 101'
              : 'Хранилище отчётов недоступно',
        },
        storageStatus(error),
      );
    }

    console.error(
      '[api/aeo-agent/run]',
      error instanceof Error ? error.message : error,
    );
    return json({ ok: false, code: 'INTERNAL', error: 'Не удалось запустить аудит' }, 500);
  }
}
