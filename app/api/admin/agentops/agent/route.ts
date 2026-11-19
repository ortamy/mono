import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAdmin } from '@/lib/admin/guard';
import { loadAgentOpsAgentDetail } from '@/lib/admin/agentops';
import { ADMIN_AGENTOPS_NO_STORE, agentOpsAdminError } from '@/lib/admin/agentops-http';

/**
 * POST /api/admin/agentops/agent — паспорт агента.
 *
 * Ключ — `agent_actor_id` (или `__unknown__` для трафика без identity). Ни id
 * актора, ни проект не принимаются из query: проект резолвится тем же
 * способом, что и в обзоре (студийный скоуп).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  days: z.number().int().optional(),
  projectSlug: z.string().trim().max(63).optional(),
  agentKey: z.string().trim().min(1).max(200),
});

export const POST = withAdmin(async (request: NextRequest) => {
  let payload: unknown = {};
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const parsed = bodySchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Укажите агента' },
      { status: 400, headers: ADMIN_AGENTOPS_NO_STORE },
    );
  }

  try {
    const result = await loadAgentOpsAgentDetail(parsed.data);
    if (!result.detail) {
      return NextResponse.json(
        { ok: false, error: 'Агент не найден' },
        { status: 404, headers: ADMIN_AGENTOPS_NO_STORE },
      );
    }
    return NextResponse.json({ ok: true, agent: result }, { headers: ADMIN_AGENTOPS_NO_STORE });
  } catch (error) {
    return agentOpsAdminError(error);
  }
});
