import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { checkRateLimit } from '@/lib/rate-limit';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { resolveWidgetClient } from '@/lib/widget-events';

/**
 * POST /api/widget/feedback — оценка ответа AI-консьержа (👍/👎).
 *
 * Виджет живёт на чужих доменах, поэтому:
 *  - api_key проверяется через resolveWidgetClient();
 *  - есть rate-limit на пару ключ+IP;
 *  - неизвестный ключ не создаёт строк;
 *  - ошибка записи не ломает чат: виджет уже поставил оценку оптимистично.
 *
 * Основное хранилище — public.widget_feedback (миграция 010). Если Supabase
 * ещё не настроен, пишем JSONL в tmp-chat/feedback.jsonl: это позволяет
 * проверить сценарий локально и не терять оценки на dev-стенде.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

const schema = z.object({
  api_key: z.string().trim().min(1).max(200),
  message_id: z.string().trim().min(3).max(120),
  rating: z.enum(['up', 'down']),
  dialog_id: z.string().trim().max(120).optional(),
});

/** Один ключ с одного IP — не больше 30 оценок за 10 минут. */
const FEEDBACK_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 30 };

type FeedbackRow = {
  clientId: string | null;
  sessionId: string | null;
  messageId: string;
  rating: 'up' | 'down';
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsJsonHeaders });
}

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

/**
 * Файловый fallback для локальной разработки и стенда без Supabase.
 * Оценки не содержат текста диалога или контактов — только id реплики.
 */
function saveLocally(row: FeedbackRow): boolean {
  try {
    const dir = process.env.MONO_CHAT_DIR || join(process.cwd(), 'tmp-chat');
    mkdirSync(dir, { recursive: true });
    appendFileSync(
      join(dir, 'feedback.jsonl'),
      `${JSON.stringify({
        client_id: row.clientId,
        session_id: row.sessionId,
        message_id: row.messageId,
        rating: row.rating,
        created_at: new Date().toISOString(),
      })}\n`,
      'utf8',
    );
    return true;
  } catch (error) {
    console.warn('[widget/feedback] file fallback failed:', error instanceof Error ? error.message : error);
    return false;
  }
}

async function saveToSupabase(row: FeedbackRow): Promise<'supabase' | 'file' | 'failed'> {
  if (!(await isSupabaseReady())) {
    return saveLocally(row) ? 'file' : 'failed';
  }

  const client = serviceClient();
  if (!client) return saveLocally(row) ? 'file' : 'failed';

  const { error } = await client.from('widget_feedback').insert({
    client_id: row.clientId,
    session_id: row.sessionId,
    message_id: row.messageId,
    rating: row.rating,
  });

  if (!error) return 'supabase';

  // Повторный клик после перезагрузки: голос уже есть, это не ошибка.
  if (error.code === '23505') return 'supabase';

  console.warn('[widget/feedback] Supabase insert failed:', error.message);
  return saveLocally(row) ? 'file' : 'failed';
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  });
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: 'Некорректный JSON' }, 400);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте оценку' }, 400);
  }

  const { api_key: apiKey, message_id: messageId, rating, dialog_id: dialogId } = parsed.data;
  const ip = ipOf(request);

  const limit = await checkRateLimit(`feedback:${apiKey}:${ip}`, FEEDBACK_RATE_LIMIT);
  if (limit.limited) {
    // Для оценки 429 не нужен: виджет не должен показывать ошибку посетителю.
    return json({ ok: true, throttled: true });
  }

  const resolved = await resolveWidgetClient(apiKey);
  if (!resolved.known) {
    // Не раскрываем, существует ли ключ: просто не пишем строку.
    return json({ ok: false });
  }

  const stored = await saveToSupabase({
    clientId: resolved.clientId,
    sessionId: dialogId || null,
    messageId,
    rating,
  });

  if (stored === 'failed') {
    return json({ ok: false, error: 'Не удалось сохранить оценку' }, 500);
  }

  return json({ ok: true, stored });
}
