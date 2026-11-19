import {
  agentOpsErrorResponse,
  agentOpsJson,
  agentOpsNotFound,
} from '@/lib/agentops/http';
import {
  agentOpsProjectForAccount,
  revokeAgentOpsIngestKey,
} from '@/lib/agentops/store';
import { withAgentOpsTenantParams } from '@/lib/agentops/tenant';

/**
 * DELETE /api/agentops/projects/[id]/keys/[keyId] — отзыв ключа.
 *
 * Отзыв идемпотентен: повторный DELETE отвечает 404 «уже отозван», а не 500.
 * Строку не удаляем: `last_used_at` и история нужны для расследования утечки.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAgentOpsTenantParams<{ id: string; keyId: string }>(
  async (_request, tenant, params) => {
    try {
      const project = await agentOpsProjectForAccount(params.id, tenant.account.id);
      if (!project) return agentOpsNotFound();

      const revoked = await revokeAgentOpsIngestKey(project.id, params.keyId);
      if (!revoked) {
        return agentOpsJson(
          { ok: false, error: 'Ключ не найден или уже отозван' },
          404,
        );
      }

      return agentOpsJson({ ok: true, revokedKeyId: params.keyId });
    } catch (error) {
      return agentOpsErrorResponse(error);
    }
  },
);
