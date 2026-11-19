import { NextResponse } from 'next/server';

import { AGENTOPS_NO_STORE, agentOpsErrorResponse } from '@/lib/agentops/http';
import { monthStartIso } from '@/lib/agentops/plans';
import {
  agentOpsPlanForAccount,
  listAgentOpsProjects,
  listStudioAgentOpsProjects,
  monthlyEventUsage,
} from '@/lib/agentops/store';
import { withAgentOpsTenant } from '@/lib/agentops/tenant';

/**
 * GET /api/agentops/usage — тариф и расход месячной квоты.
 *
 * Нужен и консоли (показать «осталось N событий»), и SDK — чтобы предупредить
 * за неделю до исчерпания, а не получить 429 в самый неподходящий момент.
 *
 * Студия (`/admin`) лимита не имеет, но расход показывается: это тот же счётчик,
 * который держит ingest.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAgentOpsTenant(async (_request, tenant) => {
  try {
    const monthStart = monthStartIso();

    if (tenant.kind === 'studio') {
      const projects = await listStudioAgentOpsProjects();
      const withUsage = await Promise.all(
        projects.map(async (project) => {
          const used = await monthlyEventUsage(project.id);
          return {
            id: project.id,
            slug: project.slug,
            name: project.name,
            environment: project.environment,
            retentionDays: project.retentionDays,
            used,
            limit: null,
            remaining: null,
          };
        }),
      );

      return NextResponse.json(
        {
          ok: true,
          scope: 'studio',
          monthStart,
          unlimited: true,
          plan: {
            id: 'studio',
            name: 'Studio',
            sku: null,
            priceUsd: 0,
            source: 'studio',
            expiresAt: null,
          },
          limits: null,
          projects: withUsage,
          totalUsed: withUsage.reduce((sum, project) => sum + project.used, 0),
        },
        { headers: AGENTOPS_NO_STORE },
      );
    }

    const plan = await agentOpsPlanForAccount(tenant.account.id);
    const projects = await listAgentOpsProjects(tenant.account.id);
    const limit = plan.plan.limits.eventsPerMonth;

    const withUsage = await Promise.all(
      projects.map(async (project) => {
        const used = await monthlyEventUsage(project.id);
        return {
          id: project.id,
          slug: project.slug,
          name: project.name,
          environment: project.environment,
          retentionDays: Math.min(project.retentionDays, plan.plan.limits.retentionDays),
          used,
          limit,
          remaining: Math.max(0, limit - used),
        };
      }),
    );

    return NextResponse.json(
      {
        ok: true,
        scope: 'account',
        monthStart,
        unlimited: false,
        plan: {
          id: plan.plan.id,
          name: plan.plan.name,
          sku: plan.sku,
          priceUsd: plan.plan.priceUsd,
          source: plan.source,
          expiresAt: plan.expiresAt,
        },
        limits: plan.plan.limits,
        projects: withUsage,
        totalUsed: withUsage.reduce((sum, project) => sum + project.used, 0),
      },
      { headers: AGENTOPS_NO_STORE },
    );
  } catch (error) {
    return agentOpsErrorResponse(error);
  }
});
