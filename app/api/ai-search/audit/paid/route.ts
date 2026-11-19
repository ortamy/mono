/**
 * Платный B2A/ AEO-сканер по x402 (Phase 2).
 *
 * Отличия от бесплатного `/api/ai-search/audit`:
 *   • ответ содержит полный технический слой (`checks`) — без оплаты его нет;
 *   • аккаунт не нужен: оплата привязана к вызову (USDC на Base);
 *   • цена и сеть — из env (`lib/x402/config.ts`), адрес получателя — только env;
 *   • без `X402_PAY_TO` роут отвечает 503: fail-closed, а не «бесплатно, но
 *     якобы платно».
 *
 * 402/settle делает `withX402` из официального SDK: до вызова handler'а
 * проверяется подпись, settle — только после успешного ответа (2xx). Поэтому
 * за 400/502 клиент не платит.
 *
 * Журнал. После ответа — строка в `x402_payments` (миграция 126): успех с tx и
 * суммой, отказ с причиной. Ошибка записи не влияет на ответ: см.
 * `lib/x402/payments.ts`. Выручку считать только по `status = 'success'`.
 */
import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { withX402 } from '@x402/next';
import type { RouteConfig } from '@x402/core/server';

import { profileById, topIssuesForProfile } from '@/lib/admin/aeo/profiles';
import { recordMonoAgentOpsEvent } from '@/lib/agentops/record';
import { runAeoScan } from '@/lib/aeo-audit/run';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { IntegrationUrlError } from '@/lib/integrations/url';
import { checkRateLimit } from '@/lib/rate-limit';
import { normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { CANONICAL_HOST } from '@/lib/site';
import {
  BAZAAR_EXTENSIONS,
  X402_RESOURCE_DESCRIPTION,
  X402_SERVICE_NAME,
  X402_SERVICE_TAGS,
} from '@/lib/x402/bazaar';
import { cdpCreateAuthHeaders, isCdpFacilitator } from '@/lib/x402/cdp-auth';
import { x402Settings } from '@/lib/x402/config';
import {
  X402_HANDLER_FAILED_HEADER,
  logX402Challenge,
  logX402Payment,
} from '@/lib/x402/payments';
import { x402ServerFor } from '@/lib/x402/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const settings = x402Settings();

const requestSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный'),
  profile: z.enum(['aeo', 'web3-trust', 'b2a-readiness']).optional(),
});

const PAID_BODY_LIMIT = 10_000;
const PAID_RATE_WINDOW_MS = 60_000;
const PAID_RATE_MAX = 30;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { 'cache-control': 'no-store', ...headers },
  });
}

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/**
 * Кэш возможностей фасилитатора.
 *
 * `x402ResourceServer.initialize()` не кэширует результат: он каждый раз чистит
 * карты supported-видов и заново дёргает `/supported`. Для GET-discovery это
 * означало бы поход в CDP на каждый запрос (и гонку: пока карты пусты, платный
 * POST получает 500). Поэтому промис инициализации живёт TTL, а не запрос.
 */
const CAPABILITIES_TTL_MS = 10 * 60_000;
let capabilities: { at: number; promise: Promise<void> } | null = null;

function ensureCapabilities(server: ReturnType<typeof x402ServerFor>): Promise<void> {
  if (!capabilities || Date.now() - capabilities.at > CAPABILITIES_TTL_MS) {
    const promise = server.initialize();
    capabilities = { at: Date.now(), promise };
    promise.catch(() => {
      // Неудачу не кэшируем: следующий запрос попробует снова.
      if (capabilities?.promise === promise) capabilities = null;
    });
  }
  return capabilities.promise;
}

/**
 * GET — бесплатный discovery: отдаёт тот же 402-челлендж, что и POST, но не
 * принимает оплату и не запускает скан. Челлендж собирает тот же SDK, поэтому
 * `accepts` совпадает с платным POST. Фасилитатор нужен только для списка
 * поддерживаемых сетей; деньги на discovery не списываются.
 */
async function discovery(): Promise<NextResponse> {
  if (!settings) return unavailable();

  const server = x402ServerFor(settings);
  try {
    // Без initialize() SDK не знает, какие scheme/network поддерживает
    // фасилитатор, и не соберёт requirements. Кэш — см. ensureCapabilities;
    // при недоступности фасилитатора честно отдаём 503.
    await ensureCapabilities(server);
  } catch {
    return json({ ok: false, error: 'x402-фасилитатор недоступен.' }, 503);
  }
  let requirements;
  try {
    requirements = await server.buildPaymentRequirementsFromOptions(
      [
        {
          scheme: 'exact',
          price: settings.price,
          network: settings.network,
          payTo: settings.payTo,
        },
      ],
      {},
    );
  } catch {
    // Фасилитатор доступен, но не поддерживает exact/нашу сеть — это не 500.
    return json({ ok: false, error: 'x402-фасилитатор не поддерживает exact/Base.' }, 503);
  }
  const paymentRequired = await server.createPaymentRequiredResponse(
    requirements,
    {
      url: `${CANONICAL_HOST}/api/ai-search/audit/paid/`,
      description: X402_RESOURCE_DESCRIPTION,
      mimeType: 'application/json',
      serviceName: X402_SERVICE_NAME,
      tags: [...X402_SERVICE_TAGS],
    },
    'Payment required',
    // GET-discovery — тот же контракт входа/выхода, что у платного POST:
    // агент, который читает только челлендж, должен видеть `{url}` и форму
    // отчёта. Четвёртый аргумент SDK кладёт объект в `extensions`.
    BAZAAR_EXTENSIONS,
  );

  return NextResponse.json(
    { error: 'Payment required' },
    {
      status: 402,
      headers: {
        'cache-control': 'no-store',
        'payment-required': Buffer.from(JSON.stringify(paymentRequired)).toString('base64'),
      },
    },
  );
}

/** POST — платный скан. Вызывается только после успешного verify. */
async function paidAudit(request: NextRequest): Promise<NextResponse> {
  if (Number(request.headers.get('content-length') ?? 0) > PAID_BODY_LIMIT) {
    return json({ ok: false, error: 'Слишком большой запрос.' }, 413);
  }

  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Некорректный запрос.' }, 400);
  }

  let normalized: string;
  try {
    normalized = normalizeAuditUrl(parsed.data.url);
  } catch (error) {
    const message = error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес.';
    return json({ ok: false, error: message }, 400);
  }

  const limit = await checkRateLimit(`x402-audit:${ipOf(request)}`, {
    windowMs: PAID_RATE_WINDOW_MS,
    max: PAID_RATE_MAX,
  });
  if (limit.limited) {
    return json(
      { ok: false, error: 'Слишком много запросов. Попробуйте через минуту.' },
      429,
      { 'retry-after': String(limit.retryAfter) },
    );
  }

  const profile = profileById(parsed.data.profile);

  try {
    const scan = await runAeoScan(normalized, { b2a: profile.id === 'b2a-readiness' });
    let payload: AuditResponse = scan.response;
    // Тот же accent, что в бесплатном роуте: профиль меняет порядок топ-3, но
    // не балл и не состав проверок.
    if (profile.rerank) {
      payload = { ...payload, topIssues: topIssuesForProfile(payload.checks, profile) };
    }
    return json(payload);
  } catch (error) {
    if (error instanceof IntegrationUrlError) {
      return json({ ok: false, error: error.message }, 400);
    }
    return json({ ok: false, error: 'Не удалось проверить сайт. Попробуйте позже.' }, 502);
  }
}

async function unavailable(): Promise<NextResponse> {
  return json(
    {
      ok: false,
      error: 'Приём x402-платежей не настроен. Укажите X402_PAY_TO в окружении сервера.',
    },
    503,
  );
}

/**
 * Обёртка обработчика: помечает 4xx/5xx, которые вернул именно он (verify уже
 * прошёл). По этому маркеру `logX402Payment` отличает «платёж проверен, settle
 * отменён» от «подпись не прошла» и не пишет в журнал мусорные строки.
 */
async function paidAuditMarked(request: NextRequest): Promise<NextResponse> {
  const response = await paidAudit(request);
  if (response.status >= 400) response.headers.set(X402_HANDLER_FAILED_HEADER, '1');
  return response;
}

/**
 * Ответы 500/502 без маркера обработчика — это сбои фасилитатора (init/verify/
 * settle), а не скан и не наш код. Клиенту нужен 503 + Retry-After: «повтори
 * позже», а не «сломалось» и не «заплати ещё раз».
 */
function facilitatorFailure(response: NextResponse): NextResponse | null {
  if (response.headers.get(X402_HANDLER_FAILED_HEADER)) return null;
  if (response.status !== 500 && response.status !== 502) return null;
  return json(
    { ok: false, error: 'x402-фасилитатор недоступен. Повторите позже.' },
    503,
    { 'retry-after': '30' },
  );
}

/**
 * Конфиг платежа. `accepts` описывает ровно то, что проверяет SDK: схему exact,
 * сеть, цену и адрес. `payTo` берётся из env; в коде адреса нет.
 */
const routeConfig: RouteConfig | null = settings
  ? {
      accepts: [
        {
          scheme: 'exact',
          price: settings.price,
          network: settings.network,
          payTo: settings.payTo,
        },
      ],
      // Без явного `resource` SDK берёт URL из входящего запроса. На Fly это
      // внутренний адрес процесса (https://0.0.0.0:8080/…), и он уезжает в
      // PaymentPayload.resource → в Bazaar-каталог CDP попадает нерабочий URL,
      // а 402index создаёт дубль вместо обновления карточки. GET-discovery
      // уже собирает канонический URL; здесь фиксируем тот же.
      resource: `${CANONICAL_HOST}/api/ai-search/audit/paid/`,
      description: X402_RESOURCE_DESCRIPTION,
      mimeType: 'application/json',
      serviceName: X402_SERVICE_NAME,
      tags: [...X402_SERVICE_TAGS],
      // `withX402` сам регистрирует bazaar-расширение, если видит этот ключ,
      // и обогащает его методом/routeTemplate по запросу. Без расширения
      // Bazaar-каталог CDP не получит input/output, и карточка 402index
      // останется без схем.
      extensions: BAZAAR_EXTENSIONS,
    }
  : null;

// Один resource server на процесс; withX402 сам инициализирует его и кэширует
// список возможностей фасилитатора. Обёртки создаём лениво, при первом запросе:
// иначе `next build` с заданным X402_PAY_TO ходил бы в фасилитатор на этапе
// сборки, а сборка не должна зависеть от чужого API.
const resourceServer = settings ? x402ServerFor(settings) : null;

/**
 * Фабрика JWT для CDP (или `null`: не CDP / нет ключей). Создаётся один раз:
 * смена секретов Fly всё равно перезапускает процесс. Нужна, чтобы отдать 503
 * до похода в фасилитатор, а не 500 из глубины SDK.
 */
const cdpAuth = settings ? cdpCreateAuthHeaders(settings.facilitatorUrl) : null;

type ProtectedHandler = (request: NextRequest) => Promise<NextResponse>;

let protectedPost: ProtectedHandler | null = null;

function paidPostHandler(): ProtectedHandler | null {
  if (!routeConfig || !resourceServer) return null;
  protectedPost ??= withX402(paidAuditMarked, routeConfig, resourceServer);
  return protectedPost;
}

/**
 * Лимит на все POST, включая неоплаченные: 402-запросы тоже не должны
 * превращаться в бесплатный способ дёргать фасилитатор.
 */
async function paymentRateLimit(request: NextRequest): Promise<NextResponse | null> {
  const limit = await checkRateLimit(`x402-http:${ipOf(request)}`, {
    windowMs: PAID_RATE_WINDOW_MS,
    max: 60,
  });
  if (!limit.limited) return null;
  return json(
    { ok: false, error: 'Слишком много запросов. Попробуйте через минуту.' },
    429,
    { 'retry-after': String(limit.retryAfter) },
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const handler = paidPostHandler();
  if (!handler) return unavailable();

  /*
   * CDP-фасилитатор без ключей: verify/settle гарантированно получат 401.
   * Честный fail-closed 503 до сетевого вызова, а не 500 из SDK.
   */
  if (settings && isCdpFacilitator(settings.facilitatorUrl) && !cdpAuth) {
    console.warn(
      '[x402] CDP facilitator выбран без CDP_API_KEY_ID/CDP_API_KEY_SECRET: платёж выключен.',
    );
    return json(
      { ok: false, error: 'Приём x402-платежей не настроен: нет ключей CDP.' },
      503,
      { 'retry-after': '60' },
    );
  }

  const limited = await paymentRateLimit(request);
  if (limited) return limited;

  const startedAt = Date.now();
  const requestId = randomUUID();
  let response: NextResponse;
  try {
    response = await handler(request);
  } catch (error) {
    /*
     * Неожиданное падение обработчика (SDK/сеть): клиенту — «повтори позже»,
     * а не 500 и не 402, который провоцирует оплату заново.
     */
    console.warn(
      '[x402] paid handler failed:',
      error instanceof Error ? error.message : String(error),
    );
    return json(
      { ok: false, error: 'x402-фасилитатор недоступен. Повторите позже.' },
      503,
      { 'retry-after': '30' },
    );
  }

  const failure = facilitatorFailure(response);
  if (failure) {
    console.warn('[x402] facilitator unavailable:', response.status);
    return failure;
  }

  /*
   * Две независимые записи, обе — после settle внутри `withX402`:
   *   • `logX402Payment` — книга денег (`x402_payments`, миграции 126–128);
   *   • `recordMonoAgentOpsEvent` — продуктовая телеметрия AgentOps
   *     (`agentops_events`, миграции 130–131). Это догфуд: наш платный роут —
   *     первый проект платформы, и по нему проверяется схема на живом трафике.
   *
   * Ждём обе до отдачи ответа: в serverless недождавшуюся работу может убить
   * процесс. Ни одна не бросает и обе ограничены таймаутом, поэтому ответ не
   * зависит от состояния БД. Параллельно, а не последовательно: два независимых
   * INSERT-а не должны складывать задержку.
   */
  const latencyMs = Date.now() - startedAt;
  await Promise.all([
    logX402Payment(request, response, settings, {}, { latencyMs, requestId }),
    recordMonoAgentOpsEvent(request, response, { latencyMs, requestId }),
  ]);

  // 402 — это «увидел цену и ушёл»; пишем отдельно, чтобы отличить от платежа.
  if (response.status === 402) {
    await logX402Challenge(request, response, {}, { requestId });
  }

  // Внутренний маркер журнала клиенту не нужен.
  response.headers.delete(X402_HANDLER_FAILED_HEADER);

  return response;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Discovery бесплатен, но не бесконечен: он ходит в CDP и ведёт к гонке
  // инициализации, поэтому лимит на IP такой же, как у платного POST.
  const limit = await checkRateLimit(`x402-discovery:${ipOf(request)}`, {
    windowMs: PAID_RATE_WINDOW_MS,
    max: 60,
  });
  if (limit.limited) {
    return json(
      { ok: false, error: 'Слишком много запросов. Попробуйте через минуту.' },
      429,
      { 'retry-after': String(limit.retryAfter) },
    );
  }
  const response = await discovery();
  // Discovery — тоже 402-челлендж, но отдельного вида: индексаторы/сканеры не
  // должны попадать в знаменатель конверсии покупателей.
  await logX402Challenge(request, response, {}, { requestId: randomUUID() });
  return response;
}
