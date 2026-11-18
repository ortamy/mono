/**
 * Общие ответы API микро-датасетов.
 *
 * Единая форма ошибки (`code` машинный + `error` для человека), чтобы панель не
 * разбирала тексты Supabase и одинаково реагировала на «миграция не применена»,
 * «уже идёт другой прогон» и обычную 500.
 */

import { NextResponse } from 'next/server';

import { DatasetStorageError } from './reports';

/** Список 30 URL — единицы килобайт; 300 КБ — защита от случайной вставки книги. */
export const MAX_DATASET_BODY_BYTES = 300_000;

export function json(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set('cache-control', 'no-store');
  return response;
}

export function fail(code: string, error: string, status: number): NextResponse {
  return json({ ok: false, code, error }, status);
}

export function storageResponse(error: DatasetStorageError): NextResponse {
  const status =
    error.code === 'active_exists'
      ? 409
      : error.code === 'invalid_input'
        ? 400
        : error.code === 'unconfigured' || error.code === 'migration_required'
          ? 503
          : 500;

  const code =
    error.code === 'active_exists'
      ? 'ACTIVE_EXISTS'
      : error.code === 'migration_required'
        ? 'MIGRATION_REQUIRED'
        : error.code === 'unconfigured'
          ? 'SUPABASE_NOT_CONFIGURED'
          : error.code === 'invalid_input'
            ? 'INVALID_INPUT'
            : 'STORAGE_ERROR';

  const message =
    error.code === 'active_exists'
      ? 'Уже идёт сборка другого датасета: дождитесь завершения.'
      : error.code === 'migration_required'
        ? 'Таблицы датасетов не созданы — выполните supabase/migrations/129_datasets.sql'
        : error.code === 'unconfigured'
          ? 'Хранилище не настроено: нужны SUPABASE_URL и SUPABASE_SERVICE_KEY'
          : 'Хранилище датасетов недоступно';

  console.error('[datasets/api] storage:', error.message);
  return fail(code, message, status);
}

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_DATASET_BODY_BYTES) {
    return {
      ok: false,
      response: fail('PAYLOAD_TOO_LARGE', 'Слишком большой список URL: максимум 500 строк', 413),
    };
  }

  const raw = await request.text().catch(() => null);
  if (raw === null) {
    return { ok: false, response: fail('BAD_REQUEST', 'Не удалось прочитать тело запроса', 400) };
  }
  if (new TextEncoder().encode(raw).length > MAX_DATASET_BODY_BYTES) {
    return {
      ok: false,
      response: fail('PAYLOAD_TOO_LARGE', 'Слишком большой список URL: максимум 500 строк', 413),
    };
  }
  if (raw.trim().length === 0) return { ok: true, value: null };

  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, response: fail('BAD_JSON', 'Тело запроса — не JSON', 400) };
  }
}
