import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';
import { latestCroRun, mergeCroAlert } from '@/lib/cro/agent-run';
import { buildCroAlertWithWarnings } from '@/lib/cro/fetcher';

/**
 * POST /api/admin/cro — the banner on the Admin Overview.
 *
 * Returns the deterministic CRO alert, overlaid with the latest valid CRO agent
 * run (if it is younger than 48 hours). The agent can only raise severity; a
 * stale or malformed run falls back to the rules. This keeps the red banner
 * honest even when providers are down.
 *
 * Auth: the same admin cookie as every other /api/admin route.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const { alert } = await buildCroAlertWithWarnings();
    const latest = await latestCroRun();
    const cro = mergeCroAlert(alert, latest);
    const response = NextResponse.json({ ok: true, cro });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/admin/cro]',
      error instanceof Error ? error.message.slice(0, 240) : 'unknown error',
    );
    return NextResponse.json(
      { ok: false, error: 'CRO не смог прочитать выручку. Повторите запрос.' },
      { status: 500 },
    );
  }
}
