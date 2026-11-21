import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import type { Account } from '@/lib/accounts/types';
import { ADMIN_COOKIE_NAME, readAdminToken } from '@/lib/admin/auth';

import {
  agentOpsAccessReason,
  agentOpsSessionDecision,
  type AgentOpsAccessReason,
} from './access';
import { AGENTOPS_NO_STORE } from './http';
import {
  agentOpsPlanForAccount,
  agentOpsProjectForAccount,
  agentOpsProjectForStudio,
} from './store';
import type { AgentOpsProject } from './types';

/**
 * Tenant-контур AgentOps: два входа, один контракт.
 *
 *   • **studio** — валидная HMAC-кука админки (`admin_token`). Владелец уже
 *     вошёл в `/admin`, поэтому отдельная почта и allowlist не нужны: доступ к
 *     AgentOps открывается тем же паролем, что и панель. Скоуп — проекты
 *     `first_party` (`mono-main` и собственные новые).
 *   • **account** — сессия клиента (`mono_account`), если аккаунту разрешено
 *     (`role='admin'` или `AGENTOPS_ALLOWLIST`). Скоуп — только свои проекты.
 *
 * `account_id` берётся только из сессии: ни тело, ни query его не задают.
 * Чужой проект отвечает 404 (а не 403), чтобы не подтверждать существование.
 */

export type AgentOpsTenant =
  | { kind: 'account'; account: Account; access: Exclude<AgentOpsAccessReason, 'none'> }
  | { kind: 'studio'; login: string; access: 'admin_session' };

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
          ? 'Нужен вход: откройте /admin (студия) или войдите в аккаунт клиента'
          : 'AgentOps не включён для этого аккаунта: нужен вход в админку или allowlist',
    },
    { status, headers: AGENTOPS_NO_STORE },
  );
}

export async function resolveAgentOpsTenant(request: NextRequest): Promise<AgentOpsTenantResult> {
  const token = await accountTokenFromRequest(request);
  const account = token ? await accountByToken(token) : null;
  const access = account ? agentOpsAccessReason(account) : 'none';
  const adminLogin = readAdminToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value);

  /*
   * Платящий клиент не должен ждать ручного allowlist: активный entitlement
   * `agentops-*` сам открывает тенантский контур. Проверку делаем только когда
   * других оснований нет — это лишний запрос к БД, но он не касается студии.
   */
  let accountAllowed = access !== 'none';
  if (account && !accountAllowed) {
    const plan = await agentOpsPlanForAccount(account.id);
    accountAllowed = plan.source === 'entitlement';
  }

  const decision = agentOpsSessionDecision({
    hasAccountSession: Boolean(token),
    accountAllowed,
    hasAdminSession: Boolean(adminLogin),
  });

  if (decision === 'studio' && adminLogin) {
    return { ok: true, tenant: { kind: 'studio', login: adminLogin, access: 'admin_session' } };
  }
  if (decision === 'account' && account) {
    return {
      ok: true,
      tenant: { kind: 'account', account, access: access as Exclude<AgentOpsAccessReason, 'none'> },
    };
  }

  return { ok: false, status: decision === 'unauthenticated' ? 401 : 403 };
}

/**
 * Проект внутри скоупа тенанта. `null` — не существует ИЛИ чужой.
 * Для studio это `account_id is null` (first_party), для клиента — его account.
 */
export async function agentOpsProjectForTenant(
  tenant: AgentOpsTenant,
  projectId: string,
): Promise<AgentOpsProject | null> {
  return tenant.kind === 'studio'
    ? agentOpsProjectForStudio(projectId)
    : agentOpsProjectForAccount(projectId, tenant.account.id);
}

export type AgentOpsHandler = (
  request: NextRequest,
  tenant: AgentOpsTenant,
) => Promise<Response>;

/**
 * Обёртка роута: без валидной сессии (админка или разрешённый аккаунт)
 * обработчик не вызывается. Возвращает `Response`, а не `NextResponse`: роуты
 * могут отдавать обычный ответ, и неявное сужение типа здесь только мешало бы.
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
