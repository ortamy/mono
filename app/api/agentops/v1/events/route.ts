import { NextResponse, type NextRequest } from 'next/server';

import {
  normalizeAgentOpsBatch,
  shouldSampleAgentOpsEvent,
} from '@/lib/agentops/events';
import { AGENTOPS_NO_STORE, agentOpsErrorResponse } from '@/lib/agentops/http';
import {
  agentOpsPlanForAccount,
  insertAgentOpsEvents,
  monthlyEventUsage,
  projectForAgentOpsIngestKey,
  upsertAgentOpsActors,
} from '@/lib/agentops/store';
import {
  AGENTOPS_LIMITS,
  type AgentOpsActorInput,
  type AgentOpsNormalizedEvent,
} from '@/lib/agentops/types';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/agentops/v1/events — публичный приём событий AgentOps.
 *
 * Контракт:
 *   • `Authorization: Bearer aops_live_…` (или `x-agentops-key`);
 *   • `{ "events": [...] }`, ≤ 100 событий, ≤ 256 КБ;
 *   • 202 `{ accepted, inserted, sampled, rejected[] }`.
 *
 * Почему 202, а не 200: событие принято и уже записано, но повтор с тем же
 * `event_id` — no-op. SDK не должен считать дедупликацию ошибкой.
 *
 * Почему CORS `*`: ключ приходит в заголовке, cookie не используется, поэтому
 * открытый origin не даёт браузеру доступа к чужим данным. Это же нужно
 * агентам, которые работают прямо из браузера/веб-песочницы.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, x-agentops-key',
  'access-control-max-age': '600',
};

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...AGENTOPS_NO_STORE, ...CORS_HEADERS, ...headers },
  });
}

/** Ключ ingest из `Authorization: Bearer` или `x-agentops-key`. */
function ingestKeyOf(request: NextRequest): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (match) return match[1].trim();

  const direct = request.headers.get('x-agentops-key');
  return direct && direct.trim() ? direct.trim() : null;
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/** IP из прокси-заголовков. Только для лимита, в БД не пишется. */
function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  /*
   * IP-лимит ДО проверки ключа: иначе перебор ключей — это бесплатный способ
   * дёргать PostgREST на каждый запрос. 600 батчей в минуту с одного IP
   * покрывают нормальный SDK и режут флуд.
   */
  const ipLimit = await checkRateLimit(`agentops:ingest:ip:${clientIp(request)}`, {
    windowMs: 60_000,
    max: 600,
  });
  if (ipLimit.limited) {
    return json(
      { ok: false, error: 'Слишком много запросов с этого адреса' },
      429,
      { 'retry-after': String(ipLimit.retryAfter) },
    );
  }

  const key = ingestKeyOf(request);
  if (!key) {
    return json(
      { ok: false, error: 'Нужен ключ ingest: Authorization: Bearer aops_live_…' },
      401,
    );
  }

  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > AGENTOPS_LIMITS.maxBodyBytes) {
    return json({ ok: false, error: 'Батч больше 256 КБ' }, 413);
  }

  let auth: Awaited<ReturnType<typeof projectForAgentOpsIngestKey>>;
  try {
    auth = await projectForAgentOpsIngestKey(key);
  } catch (error) {
    return agentOpsErrorResponse(error) as NextResponse;
  }

  if (!auth) {
    // 401 одинаков для «ключа нет», «отозван» и «проект на паузе»: по ответу
    // нельзя перебирать существующие проекты.
    return json(
      { ok: false, error: 'Ключ ingest не найден, отозван или проект приостановлен' },
      401,
    );
  }

  const limit = await checkRateLimit(`agentops:ingest:${auth.keyId}`, {
    windowMs: 60_000,
    max: AGENTOPS_LIMITS.ingestRequestsPerMinute,
  });
  if (limit.limited) {
    return json(
      { ok: false, error: 'Слишком много батчей: лимит на ключ исчерпан' },
      429,
      { 'retry-after': String(limit.retryAfter) },
    );
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return json({ ok: false, error: 'Не удалось прочитать тело запроса' }, 400);
  }

  // content-length может отсутствовать (chunked): проверяем фактический размер.
  if (Buffer.byteLength(text, 'utf8') > AGENTOPS_LIMITS.maxBodyBytes) {
    return json({ ok: false, error: 'Батч больше 256 КБ' }, 413);
  }
  if (!text.trim()) return json({ ok: false, error: 'Пустое тело запроса' }, 400);

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return json({ ok: false, error: 'Тело должно быть валидным JSON' }, 400);
  }

  const batch = normalizeAgentOpsBatch(payload, {
    projectId: auth.project.id,
    headers: request.headers,
  });
  if (batch.batchError) {
    return json({ ok: false, error: batch.batchError }, 400);
  }

  const accepted: AgentOpsNormalizedEvent[] = [];
  let sampled = 0;
  for (let index = 0; index < batch.accepted.length; index += 1) {
    const event = batch.accepted[index];
    if (shouldSampleAgentOpsEvent(event.row, auth.project.samplingRate, Math.random())) {
      accepted.push(event);
    } else {
      sampled += 1;
    }
  }

  if (accepted.length === 0) {
    const rejected = batch.rejected.slice(0, 20);
    return json(
      {
        ok: false,
        error:
          batch.rejected.length > 0
            ? 'Ни одно событие не прошло валидацию'
            : 'Пустой батч',
        accepted: 0,
        sampled: 0,
        rejected,
        rejectedCount: batch.rejected.length,
      },
      400,
    );
  }

  /*
   * Месячная квота тарифа. Считаем только tenant-проекты: у first_party
   * (mono-main) своего биллинга нет.
   *
   * Если квота уже исчерпана — 429: SDK увидит причину и не будет делать вид,
   * что события приняты. Если батч больше остатка — принимаем ровно остаток и
   * честно сообщаем `quotaSkipped`, а не теряем события молча.
   */
  let quota: { limit: number; used: number; remaining: number } | null = null;
  if (auth.project.accountId) {
    const accountPlan = await agentOpsPlanForAccount(auth.project.accountId);
    const limit = accountPlan.plan.limits.eventsPerMonth;
    const used = await monthlyEventUsage(auth.project.id);
    const remaining = Math.max(0, limit - used);
    quota = { limit, used, remaining };

    if (remaining <= 0) {
      return json(
        {
          ok: false,
          error: `Месячный лимит тарифа ${accountPlan.plan.name} исчерпан: ${limit} событий`,
          plan: accountPlan.plan.id,
          used,
          limit,
        },
        429,
        {
          'x-agentops-limit': String(limit),
          'x-agentops-used': String(used),
          'retry-after': '86400',
        },
      );
    }
  }

  let quotaSkipped = 0;
  if (quota && accepted.length > quota.remaining) {
    quotaSkipped = accepted.length - quota.remaining;
    accepted.splice(quota.remaining);
  }

  try {
    const actors = accepted
      .map((event) => event.actor)
      .filter((actor): actor is AgentOpsActorInput => actor !== null);

    const actorIds = await upsertAgentOpsActors(actors);
    const rows = accepted.map((event) => ({
      ...event.row,
      agent_actor_id: event.actor
        ? actorIds[event.actor.identity_key] ?? null
        : null,
    }));

    const stored = await insertAgentOpsEvents(rows);

    return json(
      {
        ok: true,
        accepted: rows.length,
        inserted: stored.inserted,
        sampled,
        quotaSkipped,
        ...(quota
          ? {
              quota: {
                limit: quota.limit,
                used: quota.used + rows.length,
                remaining: Math.max(0, quota.remaining - rows.length),
              },
            }
          : {}),
        rejected: batch.rejected.slice(0, 20),
        rejectedCount: batch.rejected.length,
      },
      202,
      quota
        ? {
            'x-agentops-limit': String(quota.limit),
            'x-agentops-used': String(quota.used + rows.length),
          }
        : {},
    );
  } catch (error) {
    return agentOpsErrorResponse(error) as NextResponse;
  }
}
