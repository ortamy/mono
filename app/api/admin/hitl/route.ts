import { NextResponse } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { withAdmin } from '@/lib/admin/guard';
import { appendManagerMessage, closeSession, getSession } from '@/lib/widget-sessions';

/**
 * POST /api/admin/hitl — ответ на обращение и закрытие очереди.
 *
 * Зачем из админки, если менеджер отвечает в Telegram: админка показывает
 * очередь с причинами и последней репликой, и именно здесь видно, кому ответ
 * ещё не ушёл. Переключение в мессенджер стоит контекста: там десятки чатов, а
 * очередь говорит «вот эти трое ждут».
 *
 * Ответ уходит в ту же сессию, по которой клиент ждёт (`appendManagerMessage`),
 * и попадает в виджет поллингом — то есть это не «уведомление для себя», а
 * реальная доставка клиенту.
 *
 * `close` нужен потому, что сессия сама из `waiting_manager` не выходила:
 * очередь росла монотонно, `prune` вытеснял старые сессии, и через месяц блок
 * «Ждут менеджера» показывал не очередь, а свалку.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('reply'),
    sessionId: z.string().min(1, 'Не указана сессия').max(200),
    text: z.string().trim().min(1, 'Введите ответ').max(4000),
  }),
  z.object({
    action: z.literal('close'),
    sessionId: z.string().min(1, 'Не указана сессия').max(200),
  }),
]);

export const POST = withAdmin(async (request, actor) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные' },
      { status: 400 },
    );
  }

  const { sessionId } = parsed.data;
  const session = getSession(sessionId);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Обращение не найдено' }, { status: 404 });
  }

  if (parsed.data.action === 'reply') {
    const delivered = appendManagerMessage(parsed.data.text, {
      sessionId,
      from: `admin:${actor}`,
    });

    // null — сессия уже не ждёт менеджера (кто-то ответил из Telegram или
    // обращение закрыли). Это не сбой: сообщение просто некуда доставлять.
    if (!delivered) {
      return NextResponse.json(
        { ok: false, error: 'Обращение уже не ждёт ответа — обновите очередь' },
        { status: 409 },
      );
    }

    await logAdminAction({
      actor,
      action: 'hitl_reply',
      entityType: 'session',
      entityId: sessionId,
      details: { clientName: session.clientName ?? null, length: parsed.data.text.length },
    });

    const response = NextResponse.json({
      ok: true,
      status: delivered.session.status,
      message: delivered.message,
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  }

  const closed = closeSession(sessionId);
  if (!closed) {
    return NextResponse.json({ ok: false, error: 'Обращение не найдено' }, { status: 404 });
  }

  await logAdminAction({
    actor,
    action: 'hitl_closed',
    entityType: 'session',
    entityId: sessionId,
    details: { clientName: session.clientName ?? null, reason: session.reason ?? null },
  });

  const response = NextResponse.json({ ok: true, status: closed.status });
  response.headers.set('cache-control', 'no-store');
  return response;
});
