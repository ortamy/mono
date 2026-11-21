import { z } from 'zod';

import {
  agentOpsBadRequest,
  agentOpsErrorResponse,
  agentOpsJson,
  agentOpsNotFound,
} from '@/lib/agentops/http';
import { issueAgentOpsIngestKey, listAgentOpsIngestKeys } from '@/lib/agentops/store';
import {
  agentOpsProjectForTenant,
  withAgentOpsTenantParams,
} from '@/lib/agentops/tenant';

/**
 * GET  /api/agentops/projects/[id]/keys — список ключей (без секретов).
 * POST /api/agentops/projects/[id]/keys — новый ключ ingest.
 *
 * Владение проверяется парой `(projectId, accountId)`: чужой id даёт 404, а не
 * 403 — иначе перебором можно узнать, какие проекты существуют.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  label: z.string().trim().max(80).optional(),
});

export const GET = withAgentOpsTenantParams<{ id: string }>(
  async (_request, tenant, params) => {
    try {
      const project = await agentOpsProjectForTenant(tenant, params.id);
      if (!project) return agentOpsNotFound();

      const keys = await listAgentOpsIngestKeys(project.id);
      return agentOpsJson({ ok: true, keys });
    } catch (error) {
      return agentOpsErrorResponse(error);
    }
  },
);

export const POST = withAgentOpsTenantParams<{ id: string }>(
  async (request, tenant, params) => {
    let payload: unknown = {};
    try {
      payload = await request.json();
    } catch {
      payload = {};
    }

    const parsed = bodySchema.safeParse(payload ?? {});
    if (!parsed.success) {
      return agentOpsBadRequest(parsed.error.issues[0]?.message ?? 'Проверьте label');
    }

    try {
      const project = await agentOpsProjectForTenant(tenant, params.id);
      if (!project) return agentOpsNotFound();
      if (project.status !== 'active') {
        return agentOpsJson(
          { ok: false, error: 'Проект приостановлен: новые ключи не выдаются' },
          409,
        );
      }

      const key = await issueAgentOpsIngestKey(project.id, parsed.data.label ?? 'default');

      return agentOpsJson(
        {
          ok: true,
          key: {
            id: key.id,
            prefix: key.prefix,
            value: key.value,
            label: key.label,
            createdAt: key.createdAt,
          },
          note: 'Секрет ключа показывается один раз: сохраните его сейчас',
        },
        201,
      );
    } catch (error) {
      return agentOpsErrorResponse(error);
    }
  },
);
