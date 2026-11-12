/**
 * Публичный бесплатный AEO-аудит: URL → детерминированная оценка 0–100 и,
 * когда фича включена, проба видимости в ChatGPT (Share of Voice).
 *
 * Роут анонимный, поэтому периметр важнее удобства:
 *   • URL проходит `assertFetchableUrl` (DNS + приватные адреса) на каждом хопе
 *     редиректа — это делает `lib/site-facts/fetch`;
 *   • лимит на IP в двух окнах (5 / 10 мин и 40 / сутки) через общий лимитер.
 *     Администратору (сессия `/admin` или `accounts.role = 'admin') лимит не
 *     применяется: он сканирует сайты лидов пачками, а не «пробует виджет»;
 *   • технический чек-лист — платный слой. Гостю и клиенту без роли админа
 *     `checks` не отдаются вовсе (`lib/aeo-audit/paywall.ts`): скрыть вкладку в
 *     браузере недостаточно, иначе 24 проверки остаются в JSON и DevTools;
 *   • кэш по origin+тиру 10 минут — повторный запрос не ходит в чужую сеть,
 *     а админский ответ не попадает гостю (и наоборот);
 *   • скор рубрики и формулировки собирает код; LLM вызывается только для
 *     пробы видимости, только для прочитанной страницы и только при наличии
 *     `OPENROUTER_API_KEY`. Ошибка пробы не делает скан неудачным: балл рубрики
 *     от неё не зависит.
 *
 * Ошибки: 400 — битый URL/JSON; 429 — лимит с Retry-After; 502 — сайт не
 * прочитан; 503 — фича выключена. «Сайт не прочитан» при этом остаётся 200 с
 * `readable: false`, чтобы UI показал честное состояние, а не выдуманный ноль.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { profileById, topIssuesForProfile } from '@/lib/admin/aeo/profiles';
import { scannerAccessOf } from '@/lib/admin/scanner-access';
import { auditAccessOf, auditCacheKey, withAuditAccess } from '@/lib/aeo-audit/paywall';
import { runAeoScan } from '@/lib/aeo-audit/run';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import {
  readVisibilityCache,
  visibilityCacheKey,
  writeVisibilityCache,
} from '@/lib/ai-visibility/cache';
import { hostOf } from '@/lib/ai-visibility/mention';
import { measureVisibility, visibilityEnabled } from '@/lib/ai-visibility/probe';
import { IntegrationUrlError } from '@/lib/integrations/url';
import { checkRateLimit } from '@/lib/rate-limit';
import { normalizeAuditUrl } from '@/lib/site-facts/fetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Пять ответов LLM параллельно не всегда укладываются в дефолтные 10–15 с. */
export const maxDuration = 60;

const requestSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный'),
  /**
   * Лицо отчёта для бесплатного сканера: только порядок топ-3. Балл, рубрика и
   * 24 проверки не меняются. Слаг товара сюда не передаём — это код профиля,
   * один на AEO/Web3/B2A (см. `lib/admin/aeo/profiles.ts`).
   */
  profile: z.enum(['aeo', 'web3-trust', 'b2a-readiness']).optional(),
});

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 200;

interface CacheEntry {
  expiresAt: number;
  response: AuditResponse;
}

/** In-process кэш: у каждого инстанса Render свой, но это дешевле общего. */
const cache = new Map<string, CacheEntry>();

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/**
 * Внутренняя калибровка: скрипт `scripts/calibrate-aeo.mts` прогоняет 10–20
 * сайтов подряд и не должен упираться в лимит 5/10 минут. Токен задаётся
 * только в окружении сервера; без него заголовок ничего не открывает.
 */
function isCalibration(request: Request): boolean {
  const expected = process.env.AEO_AUDIT_CALIBRATION_TOKEN;
  const provided = request.headers.get('x-aeo-calibration');
  if (!expected || !provided || expected.length !== provided.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

function cacheGet(key: string): AuditResponse | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  const response: AuditResponse = {
    ...entry.response,
    meta: { ...entry.response.meta, cached: true },
  };
  // Кэш аудита — тоже кэш: если проба пришла из него, UI не должен выдавать её
  // за свежую. Флаг `cached` относится к LLM-вызову, а не к HTTP-скану.
  if (response.visibility) {
    response.visibility = { ...response.visibility, cached: true };
  }
  return response;
}

function cacheSet(key: string, response: AuditResponse): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, response });
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { 'cache-control': 'no-store', ...headers },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (process.env.AEO_AUDIT_ENABLED === 'false') {
    return json({ ok: false, error: 'Аудит временно недоступен.' }, 503);
  }

  const ip = ipOf(request);
  const calibration = isCalibration(request);
  // Админ сканирует сайты лидов подряд, поэтому окна 5/10 мин и 40/сутки к
  // нему не применяются. Кэш по-прежнему снимает повторные запросы с того же
  // origin, а калибровка — отдельный внутренний путь (см. ниже).
  const access = calibration ? null : await scannerAccessOf(request);
  const unlimited = calibration || access?.unlimited === true;
  /**
   * Тир доступа решает две вещи сразу: попадёт ли чек-лист в ответ и в какую
   * половину кэша ляжет результат. Второго мнения об админе здесь нет —
   * `unlimited` уже посчитан по куке `/admin` и роли аккаунта.
   */
  const tier = auditAccessOf(unlimited);
  if (!unlimited) {
    const burst = await checkRateLimit(`aeo-audit:${ip}`, { windowMs: 10 * 60_000, max: 5 });
    if (burst.limited) {
      return json(
        { ok: false, error: 'Слишком много запросов. Попробуйте через несколько минут.' },
        429,
        { 'retry-after': String(burst.retryAfter) },
      );
    }
    const daily = await checkRateLimit(`aeo-audit-day:${ip}`, {
      windowMs: 24 * 60 * 60_000,
      max: 40,
    });
    if (daily.limited) {
      return json(
        { ok: false, error: 'Дневной лимит аудитов исчерпан. Попробуйте завтра.' },
        429,
        { 'retry-after': String(daily.retryAfter) },
      );
    }
  }

  if (Number(request.headers.get('content-length') ?? 0) > 10_000) {
    return json({ ok: false, error: 'Слишком большой запрос.' }, 413);
  }

  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Некорректный запрос.' }, 400);
  }
  // Неизвестный/пустой профиль — безопасный AEO: старые клиенты не присылают поле.
  const profile = profileById(parsed.data.profile);

  let normalized: string;
  try {
    normalized = normalizeAuditUrl(parsed.data.url);
  } catch (error) {
    const message = error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес.';
    return json({ ok: false, error: message }, 400);
  }

  const cacheKey = auditCacheKey(new URL(normalized).origin, tier, profile.id);
  if (!calibration) {
    const cached = cacheGet(cacheKey);
    if (cached) return json(cached);
  }

  try {
    const scan = await runAeoScan(normalized, {
      b2a: profile.id === 'b2a-readiness',
    });
    let payload: AuditResponse = scan.response;
    const { facts } = scan;

    /**
     * Пробу видимости запускаем только когда:
     *   • сайт прочитан (`readable`) — иначе нет title/description/H1, из которых
     *     берутся ниша и город; запросы будут мусором, а токены сгорят зря;
     *   • это не калибровка — скрипт гоняет 10–20 сайтов подряд, и LLM в нём
     *     сделал бы оценку невоспроизводимой и дорогой. Калибровка меряет рубрику;
     *   • фича включена и есть ключ.
     *
     * Кэш пробы — по origin+контенту, а не только по origin: запросы строятся из
     * title/description/H1, и после правок на сайте пробу нужно снять заново.
     * Это отдельный, более долгий кэш (часы), чем 10-минутный кэш аудита.
     */
    if (scan.response.readable && !calibration && visibilityEnabled()) {
      const visibilityKey = visibilityCacheKey(facts.origin, {
        title: facts.title,
        description: facts.description,
        h1: facts.h1,
      });

      let visibility = readVisibilityCache(visibilityKey);
      if (!visibility) {
        try {
          visibility = await measureVisibility({
            siteHost: hostOf(facts.origin),
            origin: facts.origin,
            title: facts.title,
            description: facts.description,
            h1: facts.h1,
            headings: facts.headings.map((heading) => heading.text),
            lang: facts.lang,
          });
        } catch (error) {
          // Проба — украшение отчёта, а не его основа: её падение не должно
          // превращать успешный скан в 500. Логируем и отдаём ответ без неё.
          console.warn(
            '[ai-search/audit] visibility probe failed:',
            error instanceof Error ? error.message : String(error),
          );
          visibility = null;
        }
        if (visibility) writeVisibilityCache(visibilityKey, visibility);
      }

      // Нет пробы — нет поля (или null): UI обязан показать пустое состояние.
      // Писать 0% вместо «не измеряли» значит утверждать то, чего мы не знаем.
      if (visibility) payload = { ...scan.response, visibility };
    }

    /*
     * Профиль меняет только подачу: те же checks, тот же балл. Делаем это до
     * `withAuditAccess`, потому что гостю `checks` обрежутся, а пересортировать
     * топ-3 можно только по полному списку. Ключ кэша уже содержит профиль,
     * поэтому AEO- и B2A-записи не смешиваются.
     */
    if (profile.rerank) {
      payload = { ...payload, topIssues: topIssuesForProfile(payload.checks, profile) };
    }

    // Кэшируем и «не прочитан»: иначе один мёртвый домен будет стоить 8 секунд
    // на каждый запрос. Оценки в таком ответе нет, так что это безопасно.
    // Калибровка всегда бьёт живую сеть и не портит кэш.
    // В кэш кладём уже обрезанный по тиру ответ: гостевая запись не должна
    // содержать чек-лист даже в памяти процесса.
    const shaped = withAuditAccess(payload, tier);
    if (!calibration) cacheSet(cacheKey, shaped);
    return json(shaped);
  } catch (error) {
    if (error instanceof IntegrationUrlError) {
      return json({ ok: false, error: error.message }, 400);
    }
    return json({ ok: false, error: 'Не удалось проверить сайт. Попробуйте позже.' }, 502);
  }
}
