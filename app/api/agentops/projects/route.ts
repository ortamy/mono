import { z } from 'zod';

import {
  deriveAgentOpsSlug,
  isValidAgentOpsSlug,
} from '@/lib/agentops/access';
import { agentOpsBadRequest, agentOpsErrorResponse, agentOpsJson } from '@/lib/agentops/http';
import { clampRetention } from '@/lib/agentops/plans';
import {
  agentOpsPlanForAccount,
  countAgentOpsProjects,
  countStudioAgentOpsProjects,
  createAgentOpsProject,
  issueAgentOpsIngestKey,
  listAgentOpsProjects,
  listStudioAgentOpsProjects,
} from '@/lib/agentops/store';
import { withAgentOpsTenant } from '@/lib/agentops/tenant';
import { AGENTOPS_LIMITS } from '@/lib/agentops/types';

/**
 * /api/agentops/projects — проекты тенанта.
 *
 * Два входа (см. `lib/agentops/tenant.ts`):
 *   • админка (`admin_token`) — студия: видит `first_party`-проекты
 *     (`mono-main`) и создаёт новые собственные;
 *   • сессия аккаунта — только свои проекты.
 *
 * `account_id` берётся только из сессии (`withAgentOpsTenant`), никогда из тела
 * или query. Список возвращает строго свой скоуп: чужой проект сюда не попадёт,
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
    const projects =
      tenant.kind === 'studio'
        ? await listStudioAgentOpsProjects()
        : await listAgentOpsProjects(tenant.account.id);

    return agentOpsJson({ ok: true, scope: tenant.kind, projects });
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
    const isStudio = tenant.kind === 'studio';
    // Лимит проектов — из тарифа. Студия ограничена тем же потолком, что и
    // раньше, чтобы один аккаунт не завёл бесконечный список.
    const accountPlan = isStudio ? null : await agentOpsPlanForAccount(tenant.account.id);
    const projectLimit = isStudio
      ? AGENTOPS_LIMITS.maxProjectsPerAccount
      : accountPlan?.plan.limits.projects ?? 1;

    const existing = isStudio
      ? await countStudioAgentOpsProjects()
      : await countAgentOpsProjects(tenant.account.id);

    if (existing >= projectLimit) {
      return agentOpsJson(
        {
          ok: false,
          error: `Лимит ${projectLimit} проектов на тарифе ${
            accountPlan?.plan.name ?? 'Free'
          }`,
        },
        409,
      );
    }

    const project = await createAgentOpsProject({
      // Студия создаёт first_party: у проекта нет клиентского аккаунта.
      accountId: isStudio ? null : tenant.account.id,
      kind: isStudio ? 'first_party' : 'tenant',
      name: parsed.data.name,
      slug,
      environment: parsed.data.environment ?? 'production',
      // Хранение у клиента не может быть дольше тарифа: иначе free-план
      // получал бы 90 дней, просто создав проект.
      retentionDays: isStudio ? 90 : clampRetention(accountPlan!.plan, 30),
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
