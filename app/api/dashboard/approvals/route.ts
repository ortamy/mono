import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import {
  parseActionPayload,
  type AgentDraft,
  type ClientBattleCard,
  type OutreachBattleCard,
} from '@/lib/agents/action-types';
import type { Agent } from '@/lib/agents/types';
import * as store from '@/lib/agents/store';
import {
  executeAction,
  rejectAction,
  type ActionErrorCode,
  type ActionExecution,
} from '@/lib/agents/tools/action-tools';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * /api/dashboard/approvals — очередь черновиков агента для кабинета клиента.
 *
 * GET  — только `pending` и только своего аккаунта. Имена агентов подставляются
 *        здесь, payload сужается до текста и клиентской проекции Battle Card:
 *        внутренние поля очереди (dedupeKey, prospectId, chatId) клиенту не
 *        нужны.
 * POST — решение `approve`/`reject`. Перед исполнением черновик перечитывается
 *        и проверяется на принадлежность аккаунту: id из тела — не пропуск.
 *
 * Почему это отдельный роут, а не `/api/admin/action-queue`: админский роут
 * отдаёт очередь всей студии и требует admin_token. Клиент не должен получать
 * чужие черновики даже в виде 403-ошибки, поэтому фильтрация — в выборке.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const decideSchema = z.object({
  id: z.string().uuid('Некорректный id действия'),
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional(),
});

const DECISION_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 120 };

function statusFor(code: ActionErrorCode): number {
  switch (code) {
    case 'NOT_FOUND':
      return 404;
    case 'NOT_PENDING':
      return 409;
    case 'INVALID_PAYLOAD':
      return 422;
    case 'CHANNEL_NOT_CONFIGURED':
      return 503;
    case 'EXECUTION_FAILED':
      return 502;
    // Машинный актор не может одобрять/отклонять (Этап 2): HITL — только человек.
    case 'NOT_HUMAN':
      return 403;
    case 'POLICY_BLOCKED':
      return 403;
  }
}

function failureResponse(result: Extract<ActionExecution, { ok: false }>) {
  return NextResponse.json(
    { ok: false, error: result.error, code: result.code, action: result.action ?? null },
    { status: statusFor(result.code) },
  );
}

/** Текст черновика. Клиент видит его и проекцию Battle Card (см. ниже). */
function draftText(agentAction: AgentDraft): string {
  const payload = agentAction.payload;
  // publish_artifact не имеет текста: у него artifactId/version. Проверяем поле,
  // а не приводим union к одному виду — иначе панель сломается на новом типе.
  if (!payload || typeof payload !== 'object' || !('text' in payload)) return '';
  const text = (payload as { text?: unknown }).text;
  return typeof text === 'string' ? text.slice(0, 4000) : '';
}

/**
 * Контакт из карточки: один и только по безопасной схеме.
 *
 * `targetSocials` собирает сервер, но строку в JSONB могли поправить руками.
 * В кабинет уходит первый почтовый адрес, затем телефон, затем сайт: списком
 * клиент не распорядится, а `javascript:` в `href` был бы XSS в панели.
 */
function cardContact(card: OutreachBattleCard): ClientBattleCard['contact'] {
  const rank = (href: string): number =>
    /^mailto:/i.test(href) ? 0 : /^tel:/i.test(href) ? 1 : 2;
  const safe = card.targetSocials
    .filter((link) => typeof link.href === 'string' && /^(mailto:|tel:|https:\/\/)/i.test(link.href))
    .sort((left, right) => rank(left.href as string) - rank(right.href as string))[0];
  return safe && safe.href ? { label: safe.label, href: safe.href } : null;
}

/**
 * Клиентская проекция карточки, а не сама карточка.
 *
 * Две границы: карточка показывается только у агентов `category: 'client'`
 * (у внутренних ролей и жизненного цикла её нет) и только после повторного
 * разбора payload схемой — доверять типу из JSONB нельзя. Битая карточка
 * отбрасывается целиком, текст черновика при этом остаётся доступен.
 */
function clientBattleCard(draft: AgentDraft, agent: Agent | undefined): ClientBattleCard | null {
  if (!agent || agent.category !== 'client') return null;

  const parsed = parseActionPayload(draft.actionType, draft.payload);
  if (!parsed.ok || parsed.payload.kind !== 'send_telegram') return null;
  const card = parsed.payload.battleCard;
  if (!card) return null;

  return {
    companyName: card.clinicName,
    city: card.city,
    painPoint: card.painPoint,
    angle: card.angle,
    draftBody: card.draftBody,
    channel: card.recommendedChannel,
    contact: cardContact(card),
  };
}

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const [allDrafts, agents] = await Promise.all([
      store.listActionDrafts({ accountId: account.id, status: 'pending', limit: 100 }),
      store.listAgents().catch(() => []),
    ]);
    /*
     * Черновик финансовой модели (098) клиенту не показывается.
     *
     * Его одобряет не клиент, а экономист-партнёр студии: до подписи это
     * внутренний документ, и кнопка «Approve» в кабинете клиента означала бы
     * «клиент сам подписал себе модель» — HITL превратился бы в формальность.
     * Строка остаётся привязанной к аккаунту (атрибуция и журнал), но в
     * клиентскую очередь не попадает.
     */
    const drafts = allDrafts.filter((draft) => draft.actionType !== 'publish_financial_model');
    const agentsById = new Map(agents.map((agent) => [agent.id, agent]));

    const response = NextResponse.json({
      ok: true,
      actions: drafts.map((draft) => ({
        id: draft.id,
        actionType: draft.actionType,
        status: draft.status,
        createdAt: draft.createdAt,
        agentName: agentsById.get(draft.agentId)?.name ?? '',
        agentSlug: agentsById.get(draft.agentId)?.slug ?? '',
        text: draftText(draft),
        battleCard: clientBattleCard(draft, agentsById.get(draft.agentId)),
        // Action Queue v2 (089): клиент видит, насколько действие рискованно и
        // что именно изменится. idempotencyKey наружу не отдаём — это серверный
        // ключ, по нему нельзя управлять очередью.
        risk: draft.risk,
        diff: draft.diff,
        policy: draft.policy,
      })),
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/dashboard/approvals] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось загрузить очередь' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const limit = await checkRateLimit(`dashboard-approvals:${account.id}`, DECISION_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много решений подряд — попробуйте позже' },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = decideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте решение' },
      { status: 400 },
    );
  }

  // Черновик читается до решения: проверка владельца обязана быть здесь, а не
  // в UI. 404 вместо 403 — чтобы по ответу нельзя было перебирать чужие id.
  let draft: AgentDraft | null;
  try {
    draft = await store.getActionDraft(parsed.data.id);
  } catch (error) {
    console.warn(
      '[api/dashboard/approvals] draft read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать действие' }, { status: 500 });
  }

  if (!draft || draft.accountId !== account.id) {
    return NextResponse.json({ ok: false, error: 'Действие не найдено' }, { status: 404 });
  }

  /*
   * Финансовую модель клиент не одобряет: подписывает партнёр-экономист студии
   * (миграция 098). 404, а не 403 — как у чужого черновика: по ответу нельзя
   * перебирать id и нельзя понять, что документ вообще существует.
   */
  if (draft.actionType === 'publish_financial_model') {
    return NextResponse.json({ ok: false, error: 'Действие не найдено' }, { status: 404 });
  }

  // Актор в аудите — клиент, а не админ: по журналу должно быть видно, кто
  // именно одобрил отправку.
  const actor = `account:${account.email}`;

  try {
    if (parsed.data.decision === 'approve') {
      const result = await executeAction(draft.id, actor);
      if (!result.ok) return failureResponse(result);
      return NextResponse.json({ ok: true, action: result.action });
    }

    const result = await rejectAction(draft.id, actor, parsed.data.reason);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json({ ok: true, action: result.action });
  } catch (error) {
    console.warn(
      '[api/dashboard/approvals] decision failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось обработать действие' }, { status: 500 });
  }
}
