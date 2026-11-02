import { randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { HR_DEMO_RUN_CARD } from '@/lib/accounts/demo';
import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { parseActionPayload } from '@/lib/agents/action-types';
import * as store from '@/lib/agents/store';
import { filterClientAgents, HR_HUNTER_SLUG } from '@/lib/dashboard-scope';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/dashboard/agents/run — запуск клиентского агента из его карточки.
 *
 * Почему не админский роут запуска: он требует `admin_token`, которого у клиента
 * нет, и отвечает 409 ролям-заглушкам. `client-hr-hunter` — именно заглушка
 * (`STUB_AGENT_SLUGS`): у неё нет ни промпта, ни задачи, и настоящий вызов
 * модели выдал бы правдоподобный, но выдуманный отчёт от имени HR-роли.
 * Поэтому запуск из кабинета — честная симуляция демо: черновик с карточкой
 * кладётся в Action Queue с меткой `seed: 'demo'`, а исполнитель на одобрении
 * ничего не отправляет (см. `executeAction`). Ни модели, ни внешних вызовов.
 *
 * Границы:
 *   • только сессия кабинета — 401 без неё;
 *   • только роль, которую аккаунт вообще видит: `filterClientAgents` отсекает
 *     запуск чужой вертикали по id, иначе подбор id стал бы обходом скоупа;
 *   • только `client-hr-hunter`; остальные клиентские роли пока отвечают 409,
 *     чтобы кнопка одного демо не запускала случайно другую роль.
 *
 * Идемпотентность: если у аккаунта уже есть подготовленный (pending) черновик
 * запуска, второй не создаётся — панель и «Одобрения» получают тот же результат.
 * Ключ с префиксом и uuid, потому что после одобрения/отклонения следующий
 * запуск обязан создать новый черновик, а не вернуть старый.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const runSchema = z.object({
  agentId: z.string().uuid('Некорректный id агента'),
});

/**
 * Демо-запуск дешёвый, но не бесплатный: каждый клик создаёт строку в очереди.
 * Десять в час — с запасом для показа и защита от случайного цикла в UI.
 */
const RUN_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 10 };

/** Префикс ключа идемпотентности: по нему ищется уже подготовленный черновик. */
const RUN_DEDUPE_PREFIX = 'demo:hr:run:';

function okResponse(draft: { id: string; createdAt: string }, reused: boolean) {
  const response = NextResponse.json({
    ok: true,
    simulated: true,
    reused,
    draft: { id: draft.id, createdAt: draft.createdAt },
  });
  // Ответ зависит от аккаунта: общей кэш-копии на этом URL быть не должно.
  response.headers.set('cache-control', 'no-store');
  return response;
}

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const limit = await checkRateLimit(`dashboard-agent-run:${account.id}`, RUN_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много запусков подряд — попробуйте позже' },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте agentId' },
      { status: 400 },
    );
  }

  try {
    const agent = await store.getAgent(parsed.data.agentId);
    if (!agent) {
      return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 404 });
    }

    // Скоуп аккаунта — до любой записи: агент другой вертикали не должен
    // запускаться даже зная его id.
    if (filterClientAgents([agent], account).length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Агент не подключён к вашему кабинету' },
        { status: 403 },
      );
    }

    if (agent.slug !== HR_HUNTER_SLUG) {
      return NextResponse.json(
        { ok: false, error: 'Запуск из кабинета пока недоступен.' },
        { status: 409 },
      );
    }

    // Повторный клик не плодит карточки: пока черновик ждёт решения, отдаём его.
    const pending = await store.listActionDrafts({
      accountId: account.id,
      status: 'pending',
      limit: 100,
    });
    const existing = pending.find((draft) => (draft.dedupeKey ?? '').startsWith(RUN_DEDUPE_PREFIX));
    if (existing) return okResponse(existing, true);

    // Payload валидируется той же схемой, что и у сида: карточка не должна
    // «уехать» в очередь битой, иначе кнопка ломает рендер «Одобрений».
    const payload = parseActionPayload('send_telegram', {
      kind: 'send_telegram',
      text: HR_DEMO_RUN_CARD.draftBody,
      battleCard: HR_DEMO_RUN_CARD,
      // Демо-метка: одобрение фиксирует статус, но ничего не отправляет.
      seed: 'demo',
    });
    if (!payload.ok) {
      console.warn('[api/dashboard/agents/run] payload rejected:', payload.error);
      return NextResponse.json(
        { ok: false, error: 'Не удалось подготовить черновик' },
        { status: 500 },
      );
    }

    const draft = await store.createActionDraft({
      agentId: agent.id,
      accountId: account.id,
      actionType: 'send_telegram',
      payload: payload.payload,
      dedupeKey: `${RUN_DEDUPE_PREFIX}${randomUUID()}`,
    });

    return okResponse(draft, false);
  } catch (error) {
    console.warn(
      '[api/dashboard/agents/run] failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось запустить агента' },
      { status: 500 },
    );
  }
}
