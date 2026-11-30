import type { GraphDefinition, GraphStatus } from '@/lib/agents/graph/schema';

/**
 * Клиент API Execution Graph для редактора.
 *
 * Один слой поверх fetch: панель не собирает URL и не разбирает ошибки по
 * месту. 409 отдаётся отдельно — редактору нужен `currentVersion`, чтобы
 * предложить перечитать граф, а не просто показать текст.
 */

export interface AdminGraphSummary {
  id: string;
  name: string;
  version: number;
  status: GraphStatus;
  definition: GraphDefinition;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminGraphAgent {
  slug: string;
  name: string;
  description?: string;
  agentType?: string;
  status?: string;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number; currentVersion?: number };

/** MIME палитры: по нему холст отличает своё перетаскивание от файлов и ссылок. */
export const PALETTE_MIME = 'application/x-mono-graph-node';

export type PalettePayload =
  | { kind: 'agent'; agentSlug: string; agentName: string }
  | { kind: 'hitl' };

async function request<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      currentVersion?: number;
    } & T;

    if (!response.ok) {
      return {
        ok: false,
        error: payload.error || 'Запрос не удался',
        status: response.status,
        ...(typeof payload.currentVersion === 'number'
          ? { currentVersion: payload.currentVersion }
          : {}),
      };
    }
    return { ok: true, data: payload };
  } catch {
    return { ok: false, error: 'Сеть недоступна', status: 0 };
  }
}

export async function fetchAdminGraphs(): Promise<ApiResult<{ graphs: AdminGraphSummary[] }>> {
  return request<{ graphs: AdminGraphSummary[] }>('/api/admin/graph/graphs');
}

export async function fetchAdminGraph(
  id: string,
): Promise<ApiResult<{ graph: AdminGraphSummary }>> {
  return request<{ graph: AdminGraphSummary }>(`/api/admin/graph/graphs/${encodeURIComponent(id)}`);
}

export async function createAdminGraph(input: {
  name: string;
  definition: GraphDefinition;
}): Promise<ApiResult<{ graph: AdminGraphSummary }>> {
  return request<{ graph: AdminGraphSummary }>('/api/admin/graph/graphs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function updateAdminGraph(
  id: string,
  input: {
    name: string;
    definition: GraphDefinition;
    expectedVersion: number;
  },
): Promise<ApiResult<{ graph: AdminGraphSummary; warnings?: string[] }>> {
  return request<{ graph: AdminGraphSummary; warnings?: string[] }>(
    `/api/admin/graph/graphs/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export async function fetchPipelineAgents(): Promise<ApiResult<{ agents: AdminGraphAgent[] }>> {
  return request<{ agents: AdminGraphAgent[] }>('/api/admin/agents');
}
