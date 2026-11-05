import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Свой лёгкий трейсинг агентов: append-only события в Supabase.
 *
 * Почему не OTel SDK и не Langfuse: у нас один Node-процесс на 512 МБ, а
 * ценность — в ответах «сколько стоил шаг», «кто ответил», «где упало», а не в
 * distributed tracing между сервисами. Поля названы по OTel (`trace_id`,
 * `span_id`, `parent_id`, `start_time`, `end_time`, `attributes`), поэтому
 * позже эти же строки можно экспортировать в OTLP без переписывания источника
 * истины.
 *
 * Инварианты:
 *   • запись никогда не бросает и не задерживает прогон — вызывается через `void`;
 *   • тела промптов и PII в `attributes` не попадают: только длины, хеши, коды;
 *   • при недоступном Supabase событие уходит в локальный JSONL (dev/тесты),
 *     а не теряется молча;
 *   • `trace_id` для одиночного прогона — новый UUID, для плана — `session.id`.
 */

export const TRACE_EVENT_NAMES = [
  'start_run',
  'llm_call',
  'tool_call',
  'generate_artifact',
  'end_run',
  'session_step',
] as const;

export type TraceEventName = (typeof TRACE_EVENT_NAMES)[number];

export type TraceStatus = 'running' | 'ok' | 'error';

/** Контекст, который передаётся из исполнителя в вызов модели и обратно. */
export interface TraceContext {
  traceId: string;
  agentSlug?: string | null;
  accountId?: string | null;
  sessionId?: string | null;
  stepIndex?: number | null;
}

export interface TraceEventInput extends TraceContext {
  name: TraceEventName;
  runId?: string | null;
  spanId?: string | null;
  parentId?: string | null;
  /** Начало события; по умолчанию `now`. */
  startTime?: Date | string;
  endTime?: Date | string | null;
  durationMs?: number | null;
  status?: TraceStatus;
  attributes?: Record<string, unknown>;
}

export interface AgentTraceEvent {
  id: string;
  traceId: string;
  spanId: string;
  parentId: string | null;
  sessionId: string | null;
  runId: string | null;
  agentSlug: string | null;
  accountId: string | null;
  stepIndex: number | null;
  name: TraceEventName;
  startTime: string;
  endTime: string | null;
  durationMs: number | null;
  status: TraceStatus;
  attributes: Record<string, unknown>;
  createdAt: string;
}

interface TraceRow {
  trace_id: string;
  span_id: string;
  parent_id: string | null;
  session_id: string | null;
  run_id: string | null;
  agent_slug: string | null;
  account_id: string | null;
  step_index: number | null;
  name: TraceEventName;
  start_time: string;
  end_time: string | null;
  duration_ms: number | null;
  status: TraceStatus;
  attributes: Record<string, unknown>;
}

const MAX_ATTRIBUTE_BYTES = 12_000;
const MAX_FILE_LINES = 5_000;
const TRIM_EVERY = 200;

const TRACE_FILE =
  process.env.MONO_AGENT_TRACE_STORE || join(process.cwd(), 'data', 'agent-trace-events.jsonl');

/** Счётчик для редкой обрезки JSONL: не читаем файл на каждое событие. */
let appendedSinceTrim = 0;

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function safeString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function safeStep(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const step = Math.trunc(value);
  return step >= 0 && step <= 63 ? step : null;
}

/**
 * Ограничить `attributes` по размеру и типам.
 *
 * jsonb-колонка принимает объект; огромный payload (отчёт, HTML) превратил бы
 * трейс во вторую копию БД. Строки режем до 500 символов, вложенные объекты
 * сериализуем и режем до 1 000. Если после этого всё ещё больше лимита —
 * сохраняем усечённый предпросмотр с явным флагом.
 */
export function compactTraceAttributes(
  attributes: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null) continue;
    const safeKey = key.slice(0, 80);
    if (typeof value === 'string') {
      result[safeKey] = value.length > 500 ? `${value.slice(0, 500)}…` : value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      result[safeKey] = value;
    } else {
      const serialized = JSON.stringify(value);
      result[safeKey] = serialized.length > 1_000 ? `${serialized.slice(0, 1_000)}…` : serialized;
    }
  }

  const json = JSON.stringify(result);
  if (Buffer.byteLength(json, 'utf8') <= MAX_ATTRIBUTE_BYTES) return result;
  return { truncated: true, preview: json.slice(0, MAX_ATTRIBUTE_BYTES) };
}

/** Собрать строку для БД. Чистая функция — используется в тестах. */
export function buildTraceRow(input: TraceEventInput, now = new Date()): TraceRow {
  const start = iso(input.startTime ?? now) ?? now.toISOString();
  const end = iso(input.endTime ?? null);
  const duration =
    typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
      ? Math.max(0, Math.round(input.durationMs))
      : end
        ? Math.max(0, Date.parse(end) - Date.parse(start))
        : null;

  return {
    trace_id: input.traceId,
    span_id: input.spanId || randomUUID(),
    parent_id: input.parentId || null,
    session_id: input.sessionId || null,
    run_id: input.runId || null,
    agent_slug: input.agentSlug || null,
    account_id: input.accountId || null,
    step_index: safeStep(input.stepIndex),
    name: input.name,
    start_time: start,
    end_time: end,
    duration_ms: duration,
    status: input.status ?? (end ? 'ok' : 'running'),
    attributes: compactTraceAttributes(input.attributes),
  };
}

function appendTraceFile(row: TraceRow): void {
  try {
    mkdirSync(dirname(TRACE_FILE), { recursive: true });
    appendFileSync(TRACE_FILE, `${JSON.stringify(row)}\n`, 'utf8');
    appendedSinceTrim += 1;
    if (appendedSinceTrim < TRIM_EVERY) return;
    appendedSinceTrim = 0;
    if (!existsSync(TRACE_FILE)) return;
    const lines = readFileSync(TRACE_FILE, 'utf8').split('\n').filter(Boolean);
    if (lines.length > MAX_FILE_LINES) {
      writeFileSync(TRACE_FILE, `${lines.slice(-MAX_FILE_LINES).join('\n')}\n`, 'utf8');
    }
  } catch (error) {
    console.warn(
      '[agents/trace] file append failed:',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    );
  }
}

/**
 * Записать событие. Fire-and-forget: вызывающий код делает `void
 * recordTraceEvent(...)`, поэтому медленный Supabase не задерживает шаг.
 */
export async function recordTraceEvent(input: TraceEventInput): Promise<void> {
  try {
    const row = buildTraceRow(input);
    if (await isSupabaseReady()) {
      const client = serviceClient();
      if (client) {
        const { error } = await client.from('agent_trace_events').insert(row);
        if (!error) return;
        console.warn('[agents/trace] insert failed:', error.message.slice(0, 200));
      }
    }
    appendTraceFile(row);
  } catch (error) {
    console.warn(
      '[agents/trace] record failed:',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    );
  }
}

/** Удобная обёртка для таймера: вернуть событие с длительностью. */
export function traceTimer(): () => number {
  const startedAt = Date.now();
  return () => Date.now() - startedAt;
}

interface TraceEventRow {
  id: string;
  trace_id: string;
  span_id: string;
  parent_id: string | null;
  session_id: string | null;
  run_id: string | null;
  agent_slug: string | null;
  account_id: string | null;
  step_index: number | null;
  name: TraceEventName;
  start_time: string;
  end_time: string | null;
  duration_ms: number | null;
  status: TraceStatus;
  attributes: Record<string, unknown> | null;
  created_at: string;
}

function mapTraceRow(row: TraceEventRow): AgentTraceEvent {
  return {
    id: row.id,
    traceId: row.trace_id,
    spanId: row.span_id,
    parentId: row.parent_id,
    sessionId: row.session_id,
    runId: row.run_id,
    agentSlug: row.agent_slug,
    accountId: row.account_id,
    stepIndex: row.step_index,
    name: row.name,
    startTime: row.start_time,
    endTime: row.end_time,
    durationMs: row.duration_ms,
    status: row.status,
    attributes: row.attributes ?? {},
    createdAt: row.created_at,
  };
}

/**
 * Последние события. `traceId` фильтрует один трейс; без него — весь поток
 * (для админского таймлайна). Файловый fallback отдаёт те же поля.
 */
export async function listTraceEvents(options: {
  traceId?: string | null;
  limit?: number;
} = {}): Promise<AgentTraceEvent[]> {
  const requested = Number.isFinite(options.limit) ? Math.trunc(options.limit as number) : 100;
  const limit = Math.min(Math.max(requested, 1), 500);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('agent_trace_events')
      .select('*')
      .order('start_time', { ascending: false })
      .limit(limit);
    if (options.traceId) query = query.eq('trace_id', options.traceId);
    const { data, error } = await query;
    if (error) throw new Error(`trace read failed: ${error.message}`);
    return ((data || []) as TraceEventRow[]).map(mapTraceRow);
  }

  if (!existsSync(TRACE_FILE)) return [];
  try {
    const rows = readFileSync(TRACE_FILE, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as TraceRow)
      .filter((row) => !options.traceId || row.trace_id === options.traceId)
      .sort((left, right) => right.start_time.localeCompare(left.start_time))
      .slice(0, limit)
      .map((row, index) =>
        mapTraceRow({
          id: `file-${index}`,
          ...row,
          attributes: row.attributes ?? {},
          created_at: row.start_time,
        }),
      );
    return rows;
  } catch (error) {
    console.warn(
      '[agents/trace] file read failed:',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    );
    return [];
  }
}
