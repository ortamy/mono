import { z } from 'zod';

import {
  deriveAgentOpsSlug,
  isValidAgentOpsSlug,
} from '@/lib/agentops/access';
import { agentOpsBadRequest, agentOpsErrorResponse, agentOpsJson } from '@/lib/agentops/http';
import {
  countAgentOpsProjects,
  createAgentOpsProject,
  issueAgentOpsIngestKey,
  listAgentOpsProjects,
} from '@/lib/agentops/store';
import { withAgentOpsTenant } from '@/lib/agentops/tenant';
import { AGENTOPS_LIMITS } from '@/lib/agentops/types';

/**
 * /api/agentops/projects — проекты тенанта.
 *
 * `account_id` берётся только из сессии (`withAgentOpsTenant`), никогда из тела
 * или query. Список возвращает строго свои проекты: чужой сюда не попадёт,
 * даже если знать его id.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название проекта').max(120),
  // Слаг опционален: если название ASCII — выведем; если нет, попросим явно.
  slug: z.string().trim().max(63).optional(),
  environment: z.enum(['production', 'staging', 'development']).optional(),
});

export const GET = withAgentOpsTenant(async (_request, tenant) => {
  try {
    const projects = await listAgentOpsProjects(tenant.account.id);
    return agentOpsJson({ ok: true, projects });
  } catch (error) {
    return agentOpsErrorResponse(error);
  }
});

export const POST = withAgentOpsTenant(async (request, tenant) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return agentOpsBadRequest('Тело должно быть валидным JSON');
  }

  const parsed = createSchema.safeParse(payload);
  if (!parsed.success) {
    return agentOpsBadRequest(parsed.error.issues[0]?.message ?? 'Проверьте поля');
  }

  const slug = parsed.data.slug
    ? parsed.data.slug.toLowerCase()
    : deriveAgentOpsSlug(parsed.data.name);

  if (!slug || !isValidAgentOpsSlug(slug)) {
    return agentOpsBadRequest(
      'Укажите slug явно: 2–63 символа, латиница, цифры и дефис (например acme-api)',
    );
  }

  try {
    const existing = await countAgentOpsProjects(tenant.account.id);
    if (existing >= AGENTOPS_LIMITS.maxProjectsPerAccount) {
      return agentOpsJson(
        {
          ok: false,
          error: `Лимит ${AGENTOPS_LIMITS.maxProjectsPerAccount} проектов на аккаунт`,
        },
        409,
      );
    }

    const project = await createAgentOpsProject({
      accountId: tenant.account.id,
      name: parsed.data.name,
      slug,
      environment: parsed.data.environment ?? 'production',
    });

    // Первый ключ выдаётся сразу: без него проект нельзя накормить событиями.
    // Секрет показывается один раз — восстановить его из БД нельзя.
    const key = await issueAgentOpsIngestKey(project.id, 'default');

    return agentOpsJson(
      {
        ok: true,
        project,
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
});
