/**
 * POST /api/parser — поиск чат-виджетов на списке сайтов.
 *
 * Тело: { "urls": ["https://company.ge", "https://hotel.ge"] }
 * Ответ: ParserResponse (см. lib/chat-widgets.ts).
 *
 * Роут серверный: браузер не может скачивать чужие страницы из-за CORS, а
 * Node-рантайм может. Сайты проверяются последовательно с паузой 1 секунда,
 * чтобы не получить бан; на каждый запрос — таймаут 10 секунд.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { z } from 'zod';

import { logSystemEvent } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import {
  MAX_PARSER_URLS,
  normalizeWidgetUrl,
  type ParserResponse,
} from '@/lib/chat-widgets';
import { saveFoundChats, scanUrls } from '@/lib/chat-widgets-server';

export const runtime = 'nodejs';

const schema = z.object({
  urls: z
    .array(z.string().trim().min(1, 'Пустой URL').max(500, 'Слишком длинный URL'))
    .min(1, 'Добавьте хотя бы один URL')
    .max(MAX_PARSER_URLS, `Максимум ${MAX_PARSER_URLS} URL за один запуск`),
});

/** Мягкий лимит: один IP — не чаще 30 запусков за 10 минут. */
const RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 30 };

function ipOf(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

function fail(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST(request: NextRequest) {
  // Парсер — внутренний инструмент админки. Проверка здесь, а не только в UI:
  // иначе клиент мог бы дёрнуть /api/parser напрямую из консоли.
  const actor = adminRequestLogin(request);
  if (!actor) {
    return fail('Требуется вход в админку', 401);
  }

  const limit = await checkRateLimit(`parser:${ipOf(request)}`, RATE_LIMIT);
  if (limit.limited) {
    return fail('Слишком много запусков подряд. Подождите пару минут.', 429);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('Некорректный JSON', 400);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return fail(first?.message ?? 'Проверьте список URL', 400);
  }

  const normalized = parsed.data.urls.map((value) => normalizeWidgetUrl(value));
  const invalid = parsed.data.urls.filter((_, index) => !normalized[index]);
  if (invalid.length > 0) {
    return fail(`Некорректный URL: ${invalid.slice(0, 3).join(', ')}`, 400);
  }

  // Повторяющиеся адреса проверяем один раз: сайт не должен получить два
  // запроса, а таблица — две одинаковые строки.
  const urls: string[] = [];
  for (const url of normalized) {
    if (url && !urls.includes(url)) urls.push(url);
  }

  const rows = await scanUrls(urls);

  let saved = true;
  let savedCount = 0;
  let saveError: string | undefined;

  try {
    savedCount = await saveFoundChats(rows);
  } catch (error) {
    saved = false;
    saveError = error instanceof Error ? error.message : 'не удалось сохранить результаты';
    console.error('[parser] save failed:', saveError);
  }

  // Активность парсера для дашборда: без этого журнала админка видит только
  // находки, но не «сколько сайтов проверили». Ошибка записи не отменяет
  // результат скана — она лишь означает, что счётчик не пополнился.
  void logSystemEvent({
    actor,
    action: 'parser_scan',
    entityType: 'parser',
    details: {
      sites: rows.length,
      widgets: rows.reduce((total, row) => total + row.widgets.length, 0),
      foundSites: rows.filter((row) => row.widgets.length > 0).length,
      saved: savedCount,
      failed: rows.filter((row) => row.status === 'error').length,
    },
  });

  const response: ParserResponse = {
    ok: true,
    checkedAt: new Date().toISOString(),
    rows,
    saved,
    savedCount,
    ...(saveError ? { saveError } : {}),
  };

  return NextResponse.json(response);
}
