'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bot, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';

import { fetchAdminAgents } from '@/lib/admin/client';
import type { AgentSummary, TaskRun } from '@/lib/agents/types';

function formatDate(value: string | null): string {
  if (!value) return 'ещё не запускался';
  try {
    return new Date(value).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

function runIcon(status: TaskRun['status']) {
  if (status === 'success') return <CheckCircle2 size={13} className="text-agentos-upText" aria-hidden="true" />;
  if (status === 'failed' || status === 'timeout') return <XCircle size={13} className="text-agentos-down" aria-hidden="true" />;
  return <Clock size={13} className="text-agentos-muted" aria-hidden="true" />;
}

export default function AgentsPanel({ active }: { active: boolean }) {
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await fetchAdminAgents();
    if (result.ok) {
      setAgents(result.agents);
      setLoaded(true);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!active || loaded) return;
    let cancelled = false;
    // setState — только после await: синхронный setState в эффекте запрещён
    // правилом react-hooks/set-state-in-effect.
    void fetchAdminAgents().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setAgents(result.agents);
        setLoaded(true);
      } else {
        setError(result.error);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [active, loaded]);

  return (
    <section aria-labelledby="admin-heading-agents">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-agents" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Агенты
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            Кто выполняет задачи и что уже сделал. Карточка показывает счётчики и последние запуски.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
        >
          <Bot size={14} aria-hidden="true" />
          Обновить
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-[6px] border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] text-agentos-down">
          {error}
        </p>
      )}

      {loading ? (
        <p className="inline-flex items-center gap-2 py-8 text-[13px] text-agentos-muted">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Загружаем агентов…
        </p>
      ) : agents.length === 0 ? (
        <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-5 py-10 text-center">
          <p className="text-[13px] text-agentos-muted">
            Агентов нет. Выполните миграцию 008 или создайте файл data/agents.json.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => {
            const successRate = agent.runsCount > 0 ? Math.round((agent.successCount / agent.runsCount) * 100) : 0;
            return (
              <article key={agent.id} className="flex flex-col rounded-[8px] border border-agentos-line bg-agentos-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-[14px] font-semibold text-agentos-ink">{agent.name}</h3>
                    <p className="mt-0.5 font-mono text-[11px] text-agentos-subtle">{agent.slug}</p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                      agent.status === 'running'
                        ? 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink'
                        : 'border-agentos-line bg-agentos-bg text-agentos-muted'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${agent.status === 'running' ? 'bg-agentos-up animate-pulse' : 'bg-agentos-faint'}`}
                      aria-hidden="true"
                    />
                    {agent.status === 'running' ? 'работает' : 'свободен'}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-[12px] leading-[1.55] text-agentos-muted">{agent.description}</p>

                <dl className="mt-3 grid grid-cols-3 gap-2 border-y border-agentos-line py-2.5">
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">Задач</dt>
                    <dd className="text-[16px] font-semibold tabular-nums text-agentos-ink">{agent.tasksCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">Запусков</dt>
                    <dd className="text-[16px] font-semibold tabular-nums text-agentos-ink">{agent.runsCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">Успех</dt>
                    <dd className="text-[16px] font-semibold tabular-nums text-agentos-ink">{successRate}%</dd>
                  </div>
                </dl>

                <p className="mt-2 text-[11px] text-agentos-faint">Последний запуск: {formatDate(agent.lastRunAt)}</p>

                <ul className="mt-2 space-y-1.5">
                  {agent.recentRuns.length === 0 ? (
                    <li className="text-[11.5px] text-agentos-muted">Запусков ещё не было.</li>
                  ) : (
                    agent.recentRuns.map((run) => (
                      <li key={run.id} className="flex items-start gap-1.5 text-[11.5px] text-agentos-muted">
                        <span className="mt-0.5 shrink-0">{runIcon(run.status)}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-agentos-ink">{run.taskName || 'Задача'}</span>
                          <span className="block truncate">{run.summary || run.status}</span>
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
