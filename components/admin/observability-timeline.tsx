'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { cn } from '@/lib/utils';

/**
 * Таймлайн наблюдаемости: что запускалось, чем ответила модель и сколько это
 * стоило.
 *
 * Источник — `GET /api/admin/observability/timeline`:
 *   • `runs` — строки `agent_runs` с телеметрией 092 (провайдер, модель,
 *     токены, стоимость, длительность);
 *   • `events` — последние `agent_trace_events`, чтобы раскрыть один прогон в
 *     последовательность шагов.
 *
 * Компонент намеренно простой: таблица и раскрывающаяся деталь, без графиков.
 * Цель — ответить на вопросы «почему дорого» и «где упало», а не заменить
 * Langfuse. Все цифры — из БД; если `usage` не пришёл, показываем «—», а не 0.
 */

interface RunRow {
  id: string;
  agentId: string;
  agentName: string;
  agentSlug: string | null;
  status: 'running' | 'success' | 'failed' | 'timeout';
  provider: string | null;
  model: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  costUsd: number | null;
  latencyMs: number | null;
  traceId: string | null;
  error: string | null;
  createdAt: string;
}

interface TraceEvent {
  id: string;
  traceId: string;
  sessionId: string | null;
  runId: string | null;
  agentSlug: string | null;
  stepIndex: number | null;
  name: 'start_run' | 'llm_call' | 'tool_call' | 'generate_artifact' | 'end_run' | 'session_step';
  startTime: string;
  endTime: string | null;
  durationMs: number | null;
  status: 'running' | 'ok' | 'error';
  attributes: Record<string, unknown>;
}

interface TimelinePayload {
  ok: boolean;
  traceAvailable?: boolean;
  runs?: RunRow[];
  events?: TraceEvent[];
  error?: string;
}

interface TracePayload {
  ok: boolean;
  events?: TraceEvent[];
  error?: string;
}

const TZ = 'Asia/Tbilisi';

function formatTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

function formatUsd(value: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? `$${value.toFixed(6)}` : '—';
}

function formatMs(value: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value} мс` : '—';
}

function formatTokens(run: RunRow): string {
  if (typeof run.promptTokens !== 'number' && typeof run.completionTokens !== 'number') return '—';
  return `${run.promptTokens ?? '—'} / ${run.completionTokens ?? '—'}`;
}

function attribute(event: TraceEvent, key: string): string | null {
  const value = event.attributes[key];
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function summarizeEvent(event: TraceEvent): string {
  const parts: string[] = [];
  const provider = attribute(event, 'provider');
  const model = attribute(event, 'model');
  if (provider) parts.push(provider);
  if (model) parts.push(model);
  const prompt = attribute(event, 'prompt_tokens');
  const completion = attribute(event, 'completion_tokens');
  if (prompt || completion) parts.push(`токены ${prompt ?? '—'}/${completion ?? '—'}`);
  const cost = attribute(event, 'cost_usd');
  if (cost) parts.push(`$${Number(cost).toFixed(6)}`);
  const kind = attribute(event, 'kind');
  if (kind) parts.push(kind);
  const tool = attribute(event, 'tool');
  if (tool) parts.push(`tool: ${tool}`);
  const error = attribute(event, 'error');
  if (error) parts.push(error);
  return parts.join(' · ') || '—';
}

const STATUS_STYLE: Record<RunRow['status'], string> = {
  success: 'border-agentos-up/40 bg-agentos-up/10 text-agentos-upText',
  failed: 'border-agentos-down/40 bg-agentos-down/10 text-agentos-down',
  timeout: 'border-agentos-warn/40 bg-agentos-warn/10 text-agentos-warn',
  running: 'border-agentos-line bg-agentos-soft text-agentos-muted',
};

export default function ObservabilityTimeline() {
  const [payload, setPayload] = useState<TimelinePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<TraceEvent[] | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/observability/timeline?limit=30', {
        cache: 'no-store',
      });
      const body = (await response.json()) as TimelinePayload;
      if (!response.ok || !body.ok) throw new Error(body.error || 'Не удалось прочитать телеметрию');
      setPayload(body);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось прочитать телеметрию');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runs = payload?.runs ?? [];
  const events = payload?.events ?? [];

  const summary = useMemo(() => {
    const totalCost = runs.reduce((sum, run) => sum + (run.costUsd ?? 0), 0);
    const pricedRuns = runs.filter((run) => typeof run.costUsd === 'number').length;
    const promptTokens = runs.reduce((sum, run) => sum + (run.promptTokens ?? 0), 0);
    const completionTokens = runs.reduce((sum, run) => sum + (run.completionTokens ?? 0), 0);
    const latencies = runs
      .map((run) => run.latencyMs)
      .filter((value): value is number => typeof value === 'number');
    const avgLatency =
      latencies.length > 0 ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null;
    return { totalCost, pricedRuns, promptTokens, completionTokens, avgLatency };
  }, [runs]);

  const openTrace = useCallback(
    async (traceId: string) => {
      if (selected === traceId) {
        setSelected(null);
        setDetail(null);
        return;
      }
      setSelected(traceId);
      const local = events.filter((event) => event.traceId === traceId);
      if (local.length > 0) {
        setDetail(local);
        return;
      }
      setDetailLoading(true);
      setDetail([]);
      try {
        const response = await fetch(
          `/api/admin/observability/timeline?traceId=${encodeURIComponent(traceId)}`,
          { cache: 'no-store' },
        );
        const body = (await response.json()) as TracePayload;
        if (!response.ok || !body.ok) throw new Error(body.error || 'Трейс не прочитан');
        setDetail(body.events ?? []);
      } catch (detailError) {
        setError(detailError instanceof Error ? detailError.message : 'Трейс не прочитан');
        setDetail([]);
      } finally {
        setDetailLoading(false);
      }
    },
    [events, selected],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-[18px] font-semibold text-agentos-ink">
            <Activity size={18} strokeWidth={2} aria-hidden="true" />
            Наблюдаемость
          </h1>
          <p className="mt-0.5 text-[12px] text-agentos-muted">
            Прогоны, стоимость модели и шаги трейса. Данные — из Supabase, без внешнего сервиса.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/admin/"
            className="inline-flex h-8 items-center rounded-control border border-agentos-line px-2.5 text-[11.5px] text-agentos-muted transition-colors hover:text-agentos-ink"
          >
            В админку
          </a>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line px-2.5 text-[11.5px] text-agentos-muted transition-colors hover:text-agentos-ink disabled:opacity-50"
          >
            {loading ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={13} aria-hidden="true" />
            )}
            Обновить
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-agentos border border-agentos-down/40 bg-agentos-down/10 px-3 py-2 text-[12px] text-agentos-down">
          {error}
        </p>
      ) : null}

      {payload && payload.traceAvailable === false ? (
        <p className="rounded-agentos border border-agentos-warn/40 bg-agentos-warn/10 px-3 py-2 text-[12px] text-agentos-warn">
          Трейс недоступен: примените миграцию 092. Стоимость прогонов уже пишется в `agent_runs`.
        </p>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Прогонов в выборке" value={String(runs.length)} />
        <SummaryCard
          label="Стоимость"
          value={formatUsd(summary.totalCost)}
          hint={`${summary.pricedRuns} с известной ценой`}
        />
        <SummaryCard
          label="Токены вход / выход"
          value={`${summary.promptTokens} / ${summary.completionTokens}`}
        />
        <SummaryCard label="Средняя латентность" value={formatMs(summary.avgLatency)} />
      </div>

      <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-agentos-line text-[10.5px] uppercase tracking-wide text-agentos-subtle">
                <th className="px-3 py-2 font-medium">Время</th>
                <th className="px-3 py-2 font-medium">Агент</th>
                <th className="px-3 py-2 font-medium">Статус</th>
                <th className="px-3 py-2 font-medium">Модель</th>
                <th className="px-3 py-2 font-medium">Токены</th>
                <th className="px-3 py-2 font-medium">Стоимость</th>
                <th className="px-3 py-2 font-medium">Латентность</th>
                <th className="px-3 py-2 font-medium">Трейс</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id} className="border-b border-agentos-line/60 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] tabular-nums text-agentos-faint">
                    {formatTime(run.createdAt)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-medium text-agentos-ink">{run.agentName}</span>
                    {run.agentSlug ? (
                      <span className="ml-1.5 font-mono text-[10px] text-agentos-faint">{run.agentSlug}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-1.5 py-px text-[10px] font-medium',
                        STATUS_STYLE[run.status],
                      )}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-agentos-muted">
                    {run.provider ? <span className="text-agentos-ink">{run.provider}</span> : '—'}
                    {run.model ? <span className="ml-1 text-[10.5px] text-agentos-faint">{run.model}</span> : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] tabular-nums text-agentos-muted">
                    {formatTokens(run)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] tabular-nums text-agentos-ink">
                    {formatUsd(run.costUsd)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] tabular-nums text-agentos-muted">
                    {formatMs(run.latencyMs)}
                  </td>
                  <td className="px-3 py-2">
                    {run.traceId ? (
                      <button
                        type="button"
                        onClick={() => void openTrace(run.traceId as string)}
                        className="inline-flex items-center gap-1 rounded-control border border-agentos-line px-1.5 py-0.5 text-[10.5px] text-agentos-muted transition-colors hover:text-agentos-ink"
                        aria-expanded={selected === run.traceId}
                      >
                        {selected === run.traceId ? (
                          <ChevronDown size={12} aria-hidden="true" />
                        ) : (
                          <ChevronRight size={12} aria-hidden="true" />
                        )}
                        шаги
                      </button>
                    ) : (
                      <span className="text-[10.5px] text-agentos-faint">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && runs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-[12px] text-agentos-muted">
                    Прогонов пока нет. Запустите агента из карточки в админке.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {selected ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card">
          <div className="flex items-center justify-between border-b border-agentos-line px-3 py-2">
            <p className="text-[12px] font-medium text-agentos-ink">Шаги трейса</p>
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setDetail(null);
              }}
              className="text-[11px] text-agentos-muted transition-colors hover:text-agentos-ink"
            >
              Закрыть
            </button>
          </div>
          {detailLoading ? (
            <p className="px-3 py-6 text-[12px] text-agentos-muted">Читаю события…</p>
          ) : (detail ?? []).length === 0 ? (
            <p className="px-3 py-6 text-[12px] text-agentos-muted">
              У этого прогона нет событий трейса. Проверьте, что миграция 092 применена.
            </p>
          ) : (
            <ol className="divide-y divide-agentos-line/60">
              {(detail ?? []).map((event) => (
                <li key={event.id} className="flex items-start gap-3 px-3 py-2">
                  <span className="w-[92px] shrink-0 font-mono text-[10.5px] tabular-nums text-agentos-faint">
                    {formatTime(event.startTime)}
                  </span>
                  <span
                    className={cn(
                      'mt-1 h-1.5 w-1.5 shrink-0 rounded-full',
                      event.status === 'error'
                        ? 'bg-agentos-down'
                        : event.status === 'running'
                          ? 'bg-agentos-warn'
                          : 'bg-agentos-up',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium text-agentos-ink">
                      {event.name}
                      {typeof event.stepIndex === 'number' ? (
                        <span className="ml-1.5 font-mono text-[10px] text-agentos-faint">
                          шаг {event.stepIndex + 1}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 break-words text-[10.5px] leading-[1.45] text-agentos-muted">
                      {summarizeEvent(event)}
                    </p>
                  </div>
                  <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-agentos-faint">
                    {formatMs(event.durationMs)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : null}

      <p className="text-[10.5px] leading-[1.5] text-agentos-subtle">
        Стоимость — расчёт по прайсу `lib/agents/pricing.ts`, а не счёт провайдера. При неизвестной модели
        стоимость остаётся «—».
      </p>
    </div>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card px-3 py-2">
      <p className="text-[10.5px] uppercase tracking-wide text-agentos-subtle">{label}</p>
      <p className="mt-0.5 font-mono text-[15px] tabular-nums text-agentos-ink">{value}</p>
      {hint ? <p className="text-[10px] text-agentos-faint">{hint}</p> : null}
    </div>
  );
}
