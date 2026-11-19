import { z } from 'zod';

import {
  agentOpsBadRequest,
  agentOpsErrorResponse,
  agentOpsJson,
  agentOpsNotFound,
} from '@/lib/agentops/http';
import {
  agentOpsProjectForAccount,
  issueAgentOpsIngestKey,
} from '@/lib/agentops/store';
import { withAgentOpsTenantParams } from '@/lib/agentops/tenant';

/**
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
      const project = await agentOpsProjectForAccount(params.id, tenant.account.id);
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
