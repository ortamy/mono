/**
 * Общие ответы API конкурентной разведки.
 *
 * Роутов четыре, и у каждого должна быть одинаковая форма ошибки: UI читает
 * `code` (машинный) и `error` (для человека). Дублировать маппинг хранилища в
 * каждом файле — гарантированно разъехаться в статусах.
 *
 * Модуль серверный: `NextResponse` и ошибки Supabase-стора.
 */

import { NextResponse } from 'next/server';

import { CompetitorStorageError } from './reports';

export function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

export function fail(code: string, error: string, status: number): NextResponse {
  return json({ ok: false, code, error }, status);
}

export function storageResponse(error: CompetitorStorageError): NextResponse {
  const status =
    error.code === 'invalid_input'
      ? 400
      : error.code === 'unconfigured' || error.code === 'migration_required'
        ? 503
        : 500;

  const code =
    error.code === 'migration_required'
      ? 'MIGRATION_REQUIRED'
      : error.code === 'unconfigured'
        ? 'SUPABASE_NOT_CONFIGURED'
        : error.code === 'invalid_input'
          ? 'INVALID_INPUT'
          : 'STORAGE_ERROR';

  const message =
    error.code === 'migration_required'
      ? 'Таблицы конкурентов не созданы — выполните миграцию 114_competitors.sql'
      : error.code === 'unconfigured'
        ? 'Хранилище не настроено: нужны SUPABASE_URL и SUPABASE_SERVICE_KEY'
        : 'Хранилище конкурентов недоступно';

  console.error('[competitors/api] storage:', error.message);
  return fail(code, message, status);
}

/** Тело маленькое (URL + четыре строки), больше 8 КБ сюда не должно прилетать. */
export const MAX_BODY_BYTES = 8_192;

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: fail('PAYLOAD_TOO_LARGE', 'Слишком большое тело запроса', 413),
    };
  }

  const raw = await request.text().catch(() => null);
  if (raw === null) {
    return { ok: false, response: fail('BAD_REQUEST', 'Не удалось прочитать тело запроса', 400) };
  }
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: fail('PAYLOAD_TOO_LARGE', 'Слишком большое тело запроса', 413),
    };
  }

  if (raw.trim().length === 0) return { ok: true, value: null };

  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, response: fail('BAD_REQUEST', 'Ожидается JSON', 400) };
  }
}
