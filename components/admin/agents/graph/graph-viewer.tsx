'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';

import { cn } from '@/lib/utils';
import type { GraphDefinition } from '@/lib/agents/graph/schema';
import { ThinkingOrb } from '../../ThinkingOrb';

/**
 * Просмотрщик Execution Graph: выбор определения, запуск прогона, polling и
 * решение HITL.
 *
 * React Flow грузится динамически (`ssr: false`): канвас работает только в
 * браузере, а страница остаётся серверной. Пока прогон `queued`/`running`,
 * компонент опрашивает `GET /api/admin/graph/runs/[id]` раз в 1.5 секунды;
 * на `interrupted` polling останавливается и появляются кнопки решения.
 */

const GraphCanvas = dynamic(() => import('./graph-canvas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-[12px] text-agentos-muted">
      Загрузка графа…
    </div>
  ),
});

interface GraphSummary {
  id: string;
  name: string;
  status: string;
  definition: GraphDefinition;
}

interface RunSnapshot {
  id: string;
  status: string;
  currentNodeId: string | null;
  history: Array<{ nodeId: string; status: 'ok' | 'error' }>;
  pendingInterrupt: { nodeId: string; title: string; options: string[] } | null;
  error: string | null;
}

type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function apiGet<T>(path: string): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) return { ok: false, error: payload.error || 'Запрос не удался' };
    return { ok: true, data: payload as T };
  } catch {
    return { ok: false, error: 'Сеть недоступна' };
  }
}

async function apiPost<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) return { ok: false, error: payload.error || 'Запрос не удался' };
    return { ok: true, data: payload as T };
  } catch {
    return { ok: false, error: 'Сеть недоступна' };
  }
}

const RUN_STATUS_LABEL: Record<string, string> = {
  queued: 'В очереди',
  running: 'Исполняется',
  interrupted: 'Ждёт решения',
  waiting_approval: 'Ждёт одобрения',
  paused: 'Пауза',
  completed: 'Завершён',
  failed: 'Ошибка',
  cancelled: 'Отменён',
};

const RUN_STATUS_TONE: Record<string, string> = {
  running: 'border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft text-agentos-ink',
  queued: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  interrupted: 'border-agentos-warn bg-agentos-soft text-agentos-ink',
  completed: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  failed: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

export default function GraphViewer() {
  const [graphs, setGraphs] = useState<GraphSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [run, setRun] = useState<RunSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState('');

  const selected = graphs.find((graph) => graph.id === selectedId) ?? graphs[0] ?? null;

  // Загрузка списка графов (на пустой базе сервер сеет демо-граф).
  useEffect(() => {
    void (async () => {
      const result = await apiGet<{ graphs: GraphSummary[] }>('/api/admin/graph/graphs');
      setLoading(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setGraphs(result.data.graphs);
      setSelectedId(result.data.graphs[0]?.id ?? null);
    })();
  }, []);

  // Polling только пока прогон идёт: на interrupted/терминальном он не нужен.
  const pollRunId =
    run && (run.status === 'queued' || run.status === 'running') ? run.id : null;

  useEffect(() => {
    if (!pollRunId) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void (async () => {
        const result = await apiGet<{ run: RunSnapshot }>(`/api/admin/graph/runs/${pollRunId}`);
        if (cancelled || !result.ok) return;
        setRun(result.data.run);
      })();
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pollRunId]);

  async function startRun() {
    if (!selected || starting) return;
    setStarting(true);
    setError('');
    const result = await apiPost<{ runId: string }>('/api/admin/graph/runs', {
      graphId: selected.id,
    });
    if (!result.ok) {
      setStarting(false);
      setError(result.error);
      return;
    }
    const snapshot = await apiGet<{ run: RunSnapshot }>(
      `/api/admin/graph/runs/${result.data.runId}`,
    );
    setStarting(false);
    if (!snapshot.ok) {
      setError(snapshot.error);
      return;
    }
    setRun(snapshot.data.run);
  }

  async function decide(decision: string) {
    if (!run || deciding) return;
    setDeciding(true);
    setError('');
    const result = await apiPost(`/api/admin/graph/runs/${run.id}/approve`, { decision });
    setDeciding(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRun((current) =>
      current ? { ...current, status: 'running', pendingInterrupt: null } : current,
    );
  }

  const statusTone = run ? (RUN_STATUS_TONE[run.status] ?? 'border-agentos-line bg-agentos-soft text-agentos-muted') : '';
  const executing = starting || (run !== null && (run.status === 'queued' || run.status === 'running'));

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 pb-8 pt-4 sm:px-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/admin"
            className="text-[11px] text-agentos-subtle transition-colors hover:text-agentos-ink"
          >
            ← Админка
          </Link>
          <h1 className="mt-1 text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Граф исполнения
          </h1>
          <p className="mt-0.5 max-w-[640px] text-[12px] leading-[1.55] text-agentos-muted">
            Детерминированный поток агентов: узлы, рёбра, ретраи и HITL. Результат узла
            передаётся следующему как контекст.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {graphs.length > 1 && (
            <select
              aria-label="Выбор графа"
              value={selected?.id ?? ''}
              onChange={(event) => {
                setSelectedId(event.target.value);
                setRun(null);
                setError('');
              }}
              className="h-9 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[12px] text-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink/20"
            >
              {graphs.map((graph) => (
                <option key={graph.id} value={graph.id}>
                  {graph.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void startRun()}
            disabled={!selected || executing}
            aria-busy={starting}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {starting ? <ThinkingOrb state="working" size={20} label="Запуск" /> : null}
            {starting ? 'Запуск…' : 'Запустить'}
          </button>
        </div>
      </header>

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[12px] text-agentos-down"
        >
          {error}
        </p>
      )}

      {run && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[11.5px] text-agentos-muted">
          <span
            className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5', statusTone)}
          >
            {RUN_STATUS_LABEL[run.status] ?? run.status}
          </span>
          {run.currentNodeId && (
            <span className="font-mono text-[10.5px] text-agentos-subtle">
              узел: {run.currentNodeId}
            </span>
          )}
          <span className="font-mono text-[10.5px] text-agentos-subtle">
            шагов: {run.history.length}
          </span>
          {run.error && <span className="text-agentos-down">{run.error}</span>}
        </div>
      )}

      {loading ? (
        <p className="inline-flex items-center gap-2 py-10 text-[13px] text-agentos-muted">
          <ThinkingOrb state="working" size={20} label="Загрузка" decorative /> Загрузка графа…
        </p>
      ) : selected ? (
        <GraphCanvas definition={selected.definition} run={run} />
      ) : (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card px-5 py-10 text-center text-[13px] text-agentos-muted">
          Графов нет. Создайте определение через POST /api/admin/graph/graphs.
        </div>
      )}

      {run?.status === 'interrupted' && run.pendingInterrupt && (
        <section
          aria-label="Решение HITL"
          className="mt-4 rounded-agentos border border-agentos-warn bg-agentos-soft px-4 py-3"
        >
          <p className="text-[12px] font-medium text-agentos-ink">
            {run.pendingInterrupt.title}
          </p>
          <p className="mt-0.5 text-[11.5px] text-agentos-muted">
            Узел «{run.pendingInterrupt.nodeId}» ждёт решения человека. Граф продолжится
            после выбора.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {run.pendingInterrupt.options.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => void decide(option)}
                disabled={deciding}
                className={cn(
                  'inline-flex h-8 items-center justify-center rounded-control px-3 text-[11.5px] font-medium transition-colors disabled:opacity-60',
                  option === 'approve'
                    ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
                    : 'border border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
                )}
              >
                {option === 'approve' ? 'Одобрить' : option === 'reject' ? 'Отклонить' : option}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
