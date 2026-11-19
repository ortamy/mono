import { NextResponse, type NextRequest } from 'next/server';

import { AGENTOPS_NO_STORE, agentOpsErrorResponse } from '@/lib/agentops/http';
import { projectForAgentOpsIngestKey } from '@/lib/agentops/store';
import {
  AGENTOPS_IDENTITY_HEADERS,
  AGENTOPS_LIMITS,
} from '@/lib/agentops/types';

/**
 * GET /api/agentops/v1/config — самодокументируемый контракт ingest'а.
 *
 * Зачем: SDK не должен хардкодить лимиты и список заголовков. Если завтра
 * появится `X-Agent-Capability`, клиент узнает об этом из конфига, а не из
 * release notes. Заодно это единственный безопасный способ показать
 * интегратору, какой проект он сейчас пишет.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, x-agentops-key',
  'access-control-max-age': '600',
};

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...AGENTOPS_NO_STORE, ...CORS_HEADERS },
  });
}

function ingestKeyOf(request: NextRequest): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (match) return match[1].trim();

  const direct = request.headers.get('x-agentops-key');
  return direct && direct.trim() ? direct.trim() : null;
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const key = ingestKeyOf(request);
  if (!key) {
    return json(
      { ok: false, error: 'Нужен ключ ingest: Authorization: Bearer aops_live_…' },
      401,
    );
  }

  let auth: Awaited<ReturnType<typeof projectForAgentOpsIngestKey>>;
  try {
    auth = await projectForAgentOpsIngestKey(key);
  } catch (error) {
    return agentOpsErrorResponse(error) as NextResponse;
  }
  if (!auth) {
    return json({ ok: false, error: 'Ключ ingest не найден или отозван' }, 401);
  }

  return json({
    ok: true,
    contractVersion: 1,
    project: {
      slug: auth.project.slug,
      name: auth.project.name,
      environment: auth.project.environment,
      retentionDays: auth.project.retentionDays,
      samplingRate: auth.project.samplingRate,
    },
    ingest: {
      maxBatchEvents: AGENTOPS_LIMITS.maxBatchEvents,
      maxBodyBytes: AGENTOPS_LIMITS.maxBodyBytes,
      maxEventBytes: AGENTOPS_LIMITS.maxEventBytes,
      maxLookbackDays: AGENTOPS_LIMITS.maxLookbackDays,
      maxFutureSkewSeconds: AGENTOPS_LIMITS.maxFutureSkewSeconds,
      maxMetaBytes: AGENTOPS_LIMITS.maxMetaBytes,
      requestsPerMinute: AGENTOPS_LIMITS.ingestRequestsPerMinute,
      /** 202 — принято; повтор с тем же id — no-op, а не ошибка. */
      acceptedStatus: 202,
    },
    identity: {
      headers: AGENTOPS_IDENTITY_HEADERS.map((spec) => ({
        header: spec.header,
        field: spec.field,
        max: spec.max,
      })),
      signatureAgentHeader: 'signature-agent',
      tiers: {
        0: 'none',
        1: 'claim',
        2: 'wallet',
        3: 'signature',
        4: 'first_party',
      },
      /** Максимум, который присваивает сам ingest: claim. Выше — только сервер. */
      maxClaimTier: 1,
    },
  });
}
