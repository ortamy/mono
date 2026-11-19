import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAdmin } from '@/lib/admin/guard';
import { loadAgentOpsAdminRequests } from '@/lib/admin/agentops';
import { ADMIN_AGENTOPS_NO_STORE, agentOpsAdminError } from '@/lib/admin/agentops-http';

/**
 * POST /api/admin/agentops/requests — список запросов с фильтрами.
 *
 * Фильтры приходят телом: их шесть, и query-строка превратилась бы в мешанину
 * из `?days=&agent=&status=`. Ответ содержит и строки, и фацеты (по каким
 * агентам/классам/причинам вообще есть данные в окне) — панель не должна
 * угадывать, что показывать в выпадающих списках.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  days: z.number().int().optional(),
  projectSlug: z.string().trim().max(63).optional(),
  agentKey: z.string().trim().max(200).optional(),
  statusClass: z.enum(['2xx', '3xx', '4xx', '5xx', '1xx']).optional(),
  declineCode: z.string().trim().max(64).optional(),
  route: z.string().trim().max(200).optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(500).optional(),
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте фильтры' },
      { status: 400, headers: ADMIN_AGENTOPS_NO_STORE },
    );
  }

  try {
    const page = await loadAgentOpsAdminRequests(parsed.data);
    return NextResponse.json({ ok: true, page }, { headers: ADMIN_AGENTOPS_NO_STORE });
  } catch (error) {
    return agentOpsAdminError(error);
  }
});
