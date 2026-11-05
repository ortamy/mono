/**
 * Публичный бесплатный AEO-аудит: URL → детерминированная оценка 0–100.
 *
 * Роут анонимный, поэтому периметр важнее удобства:
 *   • URL проходит `assertFetchableUrl` (DNS + приватные адреса) на каждом хопе
 *     редиректа — это делает `lib/site-facts/fetch`;
 *   • лимит на IP в двух окнах (5 / 10 мин и 40 / сутки) через общий лимитер;
 *   • кэш по origin 10 минут — повторный запрос не ходит в чужую сеть;
 *   • LLM не вызывается: скор и формулировки собирает код.
 *
 * Ошибки: 400 — битый URL/JSON; 429 — лимит с Retry-After; 502 — сайт не
 * прочитан; 503 — фича выключена. «Сайт не прочитан» при этом остаётся 200 с
 * `readable: false`, чтобы UI показал честное состояние, а не выдуманный ноль.
 */

import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { scoreFacts } from '@/lib/aeo-audit/rubric';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { IntegrationUrlError } from '@/lib/integrations/url';
import { checkRateLimit } from '@/lib/rate-limit';
import { fetchSiteSnapshot, normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { parseSiteFacts } from '@/lib/site-facts/parse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный'),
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
  return {
    ...entry.response,
    meta: { ...entry.response.meta, cached: true },
  };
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

export async function POST(request: Request): Promise<NextResponse> {
  if (process.env.AEO_AUDIT_ENABLED === 'false') {
    return json({ ok: false, error: 'Аудит временно недоступен.' }, 503);
  }

  const ip = ipOf(request);
  const calibration = isCalibration(request);
  if (!calibration) {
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

  let normalized: string;
  try {
    normalized = normalizeAuditUrl(parsed.data.url);
  } catch (error) {
    const message = error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес.';
    return json({ ok: false, error: message }, 400);
  }

  const cacheKey = new URL(normalized).origin;
  if (!calibration) {
    const cached = cacheGet(cacheKey);
    if (cached) return json(cached);
  }

  try {
    const snapshot = await fetchSiteSnapshot(normalized);
    const facts = parseSiteFacts(snapshot);
    const result = scoreFacts(facts);
    const response: AuditResponse = {
      ok: true,
      ...result,
      checkedAt: new Date().toISOString(),
      url: {
        requested: snapshot.requestedUrl,
        final: snapshot.origin,
      },
    };

    // Кэшируем и «не прочитан»: иначе один мёртвый домен будет стоить 8 секунд
    // на каждый запрос. Оценки в таком ответе нет, так что это безопасно.
    // Калибровка всегда бьёт живую сеть и не портит кэш.
    if (!calibration) cacheSet(cacheKey, response);
    return json(response);
  } catch (error) {
    if (error instanceof IntegrationUrlError) {
      return json({ ok: false, error: error.message }, 400);
    }
    return json({ ok: false, error: 'Не удалось проверить сайт. Попробуйте позже.' }, 502);
  }
}
