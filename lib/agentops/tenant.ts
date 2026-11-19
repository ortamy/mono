import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import type { Account } from '@/lib/accounts/types';

import { agentOpsAccessReason, type AgentOpsAccessReason } from './access';
import { AGENTOPS_NO_STORE } from './http';

/**
 * Tenant-контур AgentOps: сессия аккаунта, а не cookie админки.
 *
 * Почему не переиспользовать `withAdmin`: админка — это одна env-сессия на всю
 * студию. Ключ к SaaS — изоляция, поэтому здесь `accountByToken` и
 * `account_id`, взятый только из сессии. Ни один роут не принимает account_id
 * из тела или query.
 */

export type AgentOpsGrantedAccess = Exclude<AgentOpsAccessReason, 'none'>;

export interface AgentOpsTenant {
  account: Account;
  /** Почему доступ разрешён: для аудита и (Phase 3) биллинговой проверки. */
  access: AgentOpsGrantedAccess;
}

export type AgentOpsTenantResult =
  | { ok: true; tenant: AgentOpsTenant }
  | { ok: false; status: 401 | 403 };

/** 401 — нет сессии; 403 — сессия есть, но AgentOps аккаунту не открыт. */
export function agentOpsAuthError(status: 401 | 403): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error:
        status === 401
          ? 'Нужен вход в аккаунт: AgentOps работает по сессии, а не по ключу админки'
          : 'AgentOps не включён для этого аккаунта',
    },
    { status, headers: AGENTOPS_NO_STORE },
  );
}

export async function resolveAgentOpsTenant(request: Request): Promise<AgentOpsTenantResult> {
  const token = await accountTokenFromRequest(request);
  if (!token) return { ok: false, status: 401 };

  const account = await accountByToken(token);
  if (!account) return { ok: false, status: 401 };

  const access = agentOpsAccessReason(account);
  if (access === 'none') return { ok: false, status: 403 };

  return { ok: true, tenant: { account, access } };
}

export type AgentOpsHandler = (
  request: NextRequest,
  tenant: AgentOpsTenant,
) => Promise<Response>;

/**
 * Обёртка роута: без валидной сессии обработчик не вызывается. Возвращает
 * `Response`, а не `NextResponse`: роуты могут отдавать обычный ответ, и
 * неявное сужение типа здесь только мешало бы.
 */
export function withAgentOpsTenant(
  handler: AgentOpsHandler,
): (request: NextRequest) => Promise<Response> {
  return async function agentOpsGuarded(request: NextRequest): Promise<Response> {
    const result = await resolveAgentOpsTenant(request);
    if (!result.ok) return agentOpsAuthError(result.status);
    return handler(request, result.tenant);
  };
}

export type AgentOpsParamsHandler<P> = (
  request: NextRequest,
  tenant: AgentOpsTenant,
  params: P,
) => Promise<Response>;

/** `withAgentOpsTenant` для динамических роутов (`[id]`, `[keyId]`). */
export function withAgentOpsTenantParams<P>(
  handler: AgentOpsParamsHandler<P>,
): (request: NextRequest, context: { params: Promise<P> }) => Promise<Response> {
  return async function agentOpsGuardedParams(
    request: NextRequest,
    context: { params: Promise<P> },
  ): Promise<Response> {
    const result = await resolveAgentOpsTenant(request);
    if (!result.ok) return agentOpsAuthError(result.status);
    const params = await context.params;
    return handler(request, result.tenant, params);
  };
}
