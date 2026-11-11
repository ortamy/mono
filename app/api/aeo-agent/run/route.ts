import { NextResponse, after, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  AeoStorageError,
  createAeoReport,
  findAeoReportByOrderId,
} from '@/lib/admin/aeo/reports';
import { runAeoAgent } from '@/lib/admin/aeo/run';
import { profileIdForProductSlug } from '@/lib/admin/aeo/profiles';
import { accountById } from '@/lib/accounts/server';
import { findOrderById } from '@/lib/marketplace/orders';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import type { MarketplaceOrder } from '@/lib/marketplace/types';
import {
  AEO_MAX_COMPETITORS,
  AEO_MAX_COMPETITOR_INPUTS,
  AEO_RUN_FIELDS,
  aeoOriginKey,
  type AeoCompetitorSkipReason,
  type AeoRunField,
  type AeoRunSkippedCompetitor,
} from '@/lib/admin/aeo/types';
import { assertPublicHttpUrl, IntegrationUrlError } from '@/lib/integrations/url-policy';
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
  /** Необязателен, если сайт уже сохранён в заказе (`orderId`). */
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Слишком длинный адрес').optional(),
  clientLabel: z.string().trim().max(120, 'Слишком длинное название клиента').optional(),
  competitors: z
    .array(z.string().trim().min(1, 'Укажите адрес конкурента').max(500, 'Слишком длинный адрес'))
    // Принимаем до 10 вводов, валидными оставляем первые 3: жёсткий 400 на
    // четвёртом поле блокировал бы запуск из-за необязательного списка.
    .max(AEO_MAX_COMPETITOR_INPUTS, `Не больше ${AEO_MAX_COMPETITOR_INPUTS} конкурентов за раз`)
    .optional(),
  /**
   * Оплаченный заказ разового AEO. Если передан, аккаунт и сайт берутся из
   * заказа, а не из формы; второй отчёт по тому же заказу не создаётся.
   */
  orderId: z.string().uuid('Некорректный orderId').optional(),
}).refine((value) => Boolean(value.url || value.orderId), {
  // Пустое тело — ошибка формы, а не «сайт не задан»: так старый контракт
  // BAD_REQUEST для `{}` остаётся прежним, а `{ orderId }` проходит.
  message: 'Укажите адрес сайта или orderId',
  path: ['url'],
});

/** Статусы заказа, при которых админ может запускать отчёт. */
const PAID_ORDER_STATUSES: readonly string[] = ['paid', 'granted', 'fulfilled'];

function runFieldOf(path: readonly PropertyKey[] | undefined): AeoRunField | null {
  const first = path?.[0];
  return typeof first === 'string' && (AEO_RUN_FIELDS as readonly string[]).includes(first)
    ? (first as AeoRunField)
    : null;
}

/** Код политики URL → причина, которую увидит админ в `skipped`. */
function competitorSkipReason(error: unknown): AeoCompetitorSkipReason {
  if (error instanceof IntegrationUrlError) {
    if (error.code === 'private_host') return 'private_host';
    if (error.code === 'invalid_host') return 'invalid_host';
  }
  return 'invalid_url';
}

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
    const issue = parsed.error.issues[0];
    const field = runFieldOf(issue?.path);
    return json(
      {
        ok: false,
        code: 'BAD_REQUEST',
        // `field` оставлен для старого клиента, `fields` — общий контракт
        // Pre-Flight: UI подсвечивает конкретный input, а не одну строку внизу.
        ...(field ? { field, fields: { [field]: issue?.message ?? 'Некорректные данные' } } : {}),
        error: issue?.message ?? 'Некорректные данные',
      },
      400,
    );
  }

  /**
   * Заказ разового AEO — источник аккаунта и сайта. Если он передан, админ не
   * копирует UUID руками: `orders.account_id` уже знает владельца, а
   * `orders.site_url` — оплаченный сайт. Запуск «с улицы» остаётся без заказа.
   */
  let linkedOrder: MarketplaceOrder | null = null;
  let linkedAccountName = '';

  if (parsed.data.orderId) {
    const order = await findOrderById(parsed.data.orderId);
    if (!order) {
      return json(
        {
          ok: false,
          code: 'ORDER_NOT_FOUND',
          field: 'orderId',
          fields: { orderId: 'Заказ не найден' },
          error: 'Заказ не найден',
        },
        404,
      );
    }

    /*
     * Разовый аудит — AEO-аудитор или Web3 Trust Audit. Список один
     * (`isOneTimeProduct`), а не сравнение слага: второй товар не должен
     * требовать правки этого роута.
     */
    if (!isOneTimeProduct(order.skuId)) {
      return json(
        {
          ok: false,
          code: 'ORDER_NOT_AEO',
          field: 'orderId',
          fields: { orderId: 'Этот заказ не на аудит' },
          error: 'Этот заказ не на аудит',
        },
        400,
      );
    }

    if (!PAID_ORDER_STATUSES.includes(order.status)) {
      return json(
        {
          ok: false,
          code: 'ORDER_NOT_PAID',
          field: 'orderId',
          fields: { orderId: 'Заказ ещё не оплачен — запуск запрещён' },
          error: 'Заказ ещё не оплачен — запуск запрещён',
        },
        409,
      );
    }

    const account = await accountById(order.accountId).catch(() => null);
    if (!account) {
      return json(
        {
          ok: false,
          code: 'ORDER_ACCOUNT_MISSING',
          field: 'orderId',
          fields: { orderId: 'Аккаунт заказа не найден' },
          error: 'Аккаунт заказа не найден',
        },
        409,
      );
    }

    linkedOrder = order;
    linkedAccountName = account.clinicName.trim() || account.email;
  }

  const rawSite = linkedOrder?.siteUrl?.trim() || parsed.data.url;
  if (!rawSite) {
    return json(
      {
        ok: false,
        code: 'BAD_URL',
        field: 'url',
        fields: { url: 'Укажите адрес сайта' },
        error: 'Укажите адрес сайта',
      },
      400,
    );
  }

  let siteUrl: string;
  try {
    siteUrl = normalizeAuditUrl(rawSite);
    // Синхронная политика без DNS: протокол, домен с точкой, запрет приватных
    // литералов. Сетевую проверку (DNS, SSRF) делает `fetchSiteSnapshot` в
    // момент запроса — на каждом хопе, включая редиректы.
    assertPublicHttpUrl(siteUrl);
  } catch (error) {
    const message =
      error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес сайта';
    return json(
      { ok: false, code: 'BAD_URL', field: 'url', fields: { url: message }, error: message },
      400,
    );
  }

  // Конкуренты — best effort: необязательное поле не должно отменять запуск.
  // Нерабочие адреса уходят в `skipped`, валидные (до трёх) — в прогон.
  const siteOrigin = aeoOriginKey(siteUrl);
  const acceptedCompetitors: string[] = [];
  const skipped: AeoRunSkippedCompetitor[] = [];
  const seen = new Set<string>([siteOrigin]);

  for (const raw of parsed.data.competitors ?? []) {
    let normalized: string;
    try {
      normalized = normalizeAuditUrl(raw);
      assertPublicHttpUrl(normalized);
    } catch (error) {
      skipped.push({ input: raw, reason: competitorSkipReason(error) });
      continue;
    }

    const origin = aeoOriginKey(normalized);
    if (!origin) {
      skipped.push({ input: raw, reason: 'invalid_url' });
      continue;
    }
    if (origin === siteOrigin) {
      skipped.push({ input: raw, reason: 'own_site' });
      continue;
    }
    if (seen.has(origin)) {
      skipped.push({ input: raw, reason: 'duplicate' });
      continue;
    }
    if (acceptedCompetitors.length >= AEO_MAX_COMPETITORS) {
      skipped.push({ input: raw, reason: 'limit' });
      continue;
    }

    seen.add(origin);
    acceptedCompetitors.push(normalized);
  }

  try {
    /*
     * Один заказ = один отчёт. Если по заказу уже есть pending/running —
     * запускаем его (pending) или отдаём reportId, чтобы модалка открыла
     * существующий отчёт. Completed тоже отдаём: второй скан не нужен.
     */
    if (linkedOrder) {
      const existing = await findAeoReportByOrderId(linkedOrder.id);
      if (existing) {
        if (existing.status === 'pending') scheduleRun(existing.id);
        return json(
          {
            ok: false,
            code: 'ORDER_USED',
            error: 'Отчёт по этому заказу уже создан',
            reportId: existing.id,
            status: existing.status,
            progress: existing.progress,
          },
          409,
        );
      }
    }

    const { report, deduped } = await createAeoReport({
      siteUrl,
      siteOrigin,
      clientLabel: linkedAccountName || parsed.data.clientLabel || '',
      competitorUrls: acceptedCompetitors,
      ...(linkedOrder
        ? {
            accountId: linkedOrder.accountId,
            orderId: linkedOrder.id,
            // Лицо отчёта — из оплаченного товара. Без заказа (студийный
            // прогон) остаётся AEO-дефолт: Web3 Trust продаётся по заказу.
            profile: profileIdForProductSlug(linkedOrder.skuId),
          }
        : {}),
      createdBy: actor,
    });

    if (deduped) {
      if (report.status === 'pending') scheduleRun(report.id);
      return json(
        {
          ok: false,
          code: linkedOrder ? 'ORDER_USED' : 'RUN_IN_PROGRESS',
          error: linkedOrder
            ? 'Отчёт по этому заказу уже создан'
            : 'Прогон по этому сайту уже идёт',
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
        orderId: linkedOrder?.id ?? null,
        accountId: linkedOrder?.accountId ?? null,
        competitors: acceptedCompetitors.length,
        skipped: skipped.map((item) => item.reason),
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
        accountId: report.accountId,
        orderId: report.orderId,
        competitorUrls: report.competitorUrls,
        /**
         * Что не попало в прогон и почему. Ответ — единственное место, где это
         * видно: в БД хранятся только принятые адреса (KISS, без миграций).
         */
        skipped,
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
