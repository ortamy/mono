import { listAdminActions, type AdminActionRecord } from '@/lib/admin/audit';
import { isSupabaseReady } from '@/lib/store/supabase';

import type { AgentDraft } from '../action-types';
import { listActionDrafts, listAgentRuns, listAgents, listRuns, listTasks } from '../store';
import type { AgentRun, TaskRun } from '../types';

/**
 * «Зрение» системного доктора (`system-doctor`): корпус ошибок продакшена.
 *
 * Отдельной таблицы ошибок в проекте нет. Факты живут в четырёх местах:
 *   • `admin_actions` — `llm_error`, `agent.run_failed`, `task.run_failed`,
 *     `action.execute_failed`; пишется только в Supabase (logSystemEvent);
 *   • `agent_runs` / `task_runs` — упавшие и упавшие по таймауту прогоны с текстом ошибки;
 *   • `action_queue` — причина последней неудачной отправки черновика.
 *
 * Модуль не отдаёт модели сырые сотни строк: класс ошибки, частота, первое и
 * последнее событие и два примера считает детерминированный код, а модель
 * только объясняет последствия. Тот же принцип, что у `lifecycle-fetcher` и
 * `migration-checker`: решение о фактах принимает код, не LLM.
 *
 * Данные недоверенные: текст ошибки приходит от провайдера и может содержать
 * пользовательский ввод. Вызывающая сторона оборачивает блок в `wrapUntrusted`
 * (executive.ts), а здесь сообщение нормализуется и обрезается.
 *
 * Модуль ничего не бросает и ничего не меняет. Файловый режим честно помечает
 * журнал `admin_actions` недоступным: `logSystemEvent` в него не пишет, а
 * упавшие прогоны из `data/*.json` читаются, поэтому «журнала нет» и «ошибок
 * нет» остаются разными состояниями.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Окно разбора по умолчанию: неделя — столько же, сколько у проактивного письма. */
export const DEFAULT_WINDOW_DAYS = 7;
/** Больше месяца корпус не нужен: старые ошибки уже разобраны или не актуальны. */
export const MAX_WINDOW_DAYS = 30;
/** Потолок текста одного сообщения: полные ответы провайдеров бывают на килобайты. */
const MESSAGE_LIMIT = 160;
/** Сколько примеров показываем на паттерн. */
const MAX_PATTERN_SAMPLES = 2;
/** Сколько разных источников перечисляем у паттерна: дальше это уже шум. */
const MAX_PATTERN_ACTORS = 6;
/** Сколько строк «последние упавшие прогоны» показываем. */
const MAX_RECENT_RUNS = 10;
/** Сколько записей журнала читаем: ошибки редкие, 2000 последних действий хватает. */
const ADMIN_ACTIONS_READ_LIMIT = 2000;
/** Потолок прогонов каждого вида. */
const RUNS_READ_LIMIT = 200;

/**
 * Действия журнала, которые считаются ошибками.
 *
 * `api_error` и `parser_error` сюда намеренно не входят: метрика
 * (`lib/admin/metrics.ts`) их считает, но ни один писатель проекта таких
 * событий не создаёт — включить их значило бы обещать данные, которых нет.
 */
export const ERROR_ACTIONS = [
  'llm_error',
  'agent.run_failed',
  'task.run_failed',
  'action.execute_failed',
] as const;

export type ErrorAction = (typeof ERROR_ACTIONS)[number];

export type ErrorChannel = 'admin_actions' | 'agent_runs' | 'task_runs' | 'action_queue';

/**
 * Класс ошибки. Ключи стабильные и английские: по ним группируется корпус, а
 * человеческая подпись — только для текста промпта.
 */
export type ErrorClassKey =
  | 'provider_balance'
  | 'provider_auth'
  | 'provider_rate_limit'
  | 'provider_unavailable'
  | 'timeout'
  | 'schema'
  | 'delivery'
  | 'unknown';

const ERROR_CLASS_LABELS: Record<ErrorClassKey, string> = {
  provider_balance: 'провайдер: нет баланса (402)',
  provider_auth: 'провайдер: ключ или доступ (401/403)',
  provider_rate_limit: 'провайдер: лимит запросов (429)',
  provider_unavailable: 'провайдер: недоступен (5xx)',
  timeout: 'таймаут',
  schema: 'схема БД или миграция',
  delivery: 'доставка сообщения',
  unknown: 'не классифицировано',
};

export interface ErrorEvent {
  at: string;
  channel: ErrorChannel;
  /** Действие журнала или синтетическое имя вида `agent_run.failed`. */
  action: string;
  /** Провайдер, slug агента или усечённый id: «кто это сломал». */
  actor: string | null;
  message: string;
  errorClass: ErrorClassKey;
}

export interface ErrorPattern {
  errorClass: ErrorClassKey;
  count: number;
  firstAt: string;
  lastAt: string;
  actors: string[];
  samples: string[];
}

export interface ErrorCorpusMeta {
  days: number;
  fromIso: string;
  tillIso: string;
  /** Источники, которые не удалось прочитать. Пусто — прочитали всё. */
  unavailable: string[];
}

export type ErrorCorpusResult =
  | {
      ok: true;
      digest: string;
      unavailable: string[];
      /**
       * Сколько событий попало в окно. Ноль — либо чистое окно, либо слепой
       * источник; различать их должен читатель по `unavailable`.
       */
      events: number;
      /**
       * Паттерны по классам в порядке частоты. Нужны не промпту (там уже
       * `digest`), а детерминированному триггеру skill-гайдов: «один класс
       * повторился» — это структурный факт, а не текст отчёта.
       */
      patterns: ErrorPattern[];
    }
  | { ok: false; error: string };

export function isErrorAction(value: string): value is ErrorAction {
  return (ERROR_ACTIONS as readonly string[]).includes(value);
}

/**
 * Разложить сообщение по классу.
 *
 * Порядок проверок важен: 402 приходит вместе со словом `Insufficient`, а
 * `429 Provider returned error` содержит и «provider», и код — код должен
 * победить. `action.execute_failed` — всегда доставка: ошибка отправки
 * Telegram/почты не про провайдера модели, даже если в тексте есть 401.
 */
export function classifyError(action: string, message: string): ErrorClassKey {
  if (action === 'action.execute_failed') return 'delivery';

  const text = message.toLowerCase();

  if (/insufficient|not enough|402|balance|баланс|недостаточно средств/.test(text)) {
    return 'provider_balance';
  }
  if (/429|rate[\s_-]?limit|too many requests|слишком много запросов/.test(text)) {
    return 'provider_rate_limit';
  }
  if (/401|403|unauthori[sz]ed|invalid api key|forbidden|api key/.test(text)) {
    return 'provider_auth';
  }
  if (
    /50[0-9]|provider returned error|service unavailable|overloaded|bad gateway|gateway timeout|внутренняя ошибка/.test(
      text,
    )
  ) {
    return 'provider_unavailable';
  }
  if (/timeout|timed out|etimedout|deadline|таймаут|тайм-аут/.test(text)) {
    return 'timeout';
  }
  if (
    /does not exist|schema cache|could not find the table|relation .* does not exist|column .* does not exist|migration|миграц/.test(
      text,
    )
  ) {
    return 'schema';
  }
  if (/telegram|webhook|chat not found|chat_id|bot was blocked|unable to deliver/.test(text)) {
    return 'delivery';
  }
  return 'unknown';
}

/**
 * Схлопнуть сообщение в одну строку и вырезать идентификаторы запроса.
 *
 * Иначе две одинаковые ошибки провайдера выглядят как разные паттерны из-за
 * `request_id`, а полный ответ OpenRouter (несколько килобайт JSON) раздувает
 * промпт. Персональные данные здесь не вычищаются: журнал и так внутренний, а
 * вырезание имён сделало бы разбор невозможным.
 */
export function normalizeErrorMessage(raw: string, limit = MESSAGE_LIMIT): string {
  const collapsed = raw
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      '<id>',
    )
    .replace(/\b(request[_-]?id|trace[_-]?id|session[_-]?id)[:=]\s*[^\s,}]+/gi, '$1=<id>')
    .replace(/\b[0-9a-f]{16,}\b/gi, '<id>')
    .replace(/\s+/g, ' ')
    .trim();
  return collapsed.slice(0, limit);
}

function stamp(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 16).replace('T', ' ') : iso;
}

function stringField(details: Record<string, unknown> | null, key: string): string {
  const value = details ? details[key] : null;
  return typeof value === 'string' ? value.trim() : '';
}

/** Текст ошибки из строки журнала: писатели кладут его в `details`. */
function actionMessage(record: AdminActionRecord): string {
  return (
    stringField(record.details, 'message') ||
    stringField(record.details, 'error') ||
    stringField(record.details, 'reason') ||
    record.action
  );
}

export function groupErrorPatterns(events: readonly ErrorEvent[]): ErrorPattern[] {
  const grouped: Record<string, ErrorPattern> = {};

  for (const event of events) {
    const existing = grouped[event.errorClass];
    if (!existing) {
      grouped[event.errorClass] = {
        errorClass: event.errorClass,
        count: 1,
        firstAt: event.at,
        lastAt: event.at,
        actors: event.actor ? [event.actor] : [],
        samples: [event.message],
      };
      continue;
    }

    existing.count += 1;
    // События приходят отсортированными по убыванию, поэтому «последнее» — уже
    // записанное, а «первое» — то, что пришло последним в обходе.
    if (Date.parse(event.at) < Date.parse(existing.firstAt)) existing.firstAt = event.at;
    if (Date.parse(event.at) > Date.parse(existing.lastAt)) existing.lastAt = event.at;
    if (
      event.actor &&
      existing.actors.indexOf(event.actor) === -1 &&
      existing.actors.length < MAX_PATTERN_ACTORS
    ) {
      existing.actors.push(event.actor);
    }
    if (existing.samples.indexOf(event.message) === -1 && existing.samples.length < MAX_PATTERN_SAMPLES) {
      existing.samples.push(event.message);
    }
  }

  return Object.keys(grouped)
    .map((key) => grouped[key])
    .sort((left, right) => right.count - left.count || left.errorClass.localeCompare(right.errorClass));
}

function channelLine(events: readonly ErrorEvent[]): string {
  const counts: Record<string, number> = {};
  for (const event of events) counts[event.channel] = (counts[event.channel] ?? 0) + 1;
  const names = Object.keys(counts);
  if (names.length === 0) return 'none';
  return names.map((name) => `${name}=${counts[name]}`).join(', ');
}

/**
 * Текст блока фактов для промпта.
 *
 * «Нет событий» и «источник не прочитан» — разные строки, и это принципиально:
 * модель не должна выдать «всё чисто», когда журнал просто недоступен.
 */
export function formatErrorCorpus(events: readonly ErrorEvent[], meta: ErrorCorpusMeta): string {
  const patterns = groupErrorPatterns(events);
  const lines: string[] = [];

  lines.push(
    `ERROR CORPUS — last ${meta.days} days, ${stamp(meta.fromIso)} .. ${stamp(meta.tillIso)} UTC`,
    `Total events: ${events.length}. Patterns: ${patterns.length}.`,
    `Channels: ${channelLine(events)}.`,
    `Unavailable sources: ${meta.unavailable.length > 0 ? meta.unavailable.join('; ') : 'none'}.`,
  );

  if (events.length === 0) {
    lines.push(
      meta.unavailable.length > 0
        ? 'No error events in the readable sources. Some sources were unavailable, so this is NOT proof that there were no errors: say which source could not be read.'
        : 'No error events recorded. The journal was readable: this is a clean window, not a missing one.',
    );
    return lines.join('\n');
  }

  lines.push('', 'Patterns (by frequency):');
  patterns.forEach((pattern, index) => {
    const actors = pattern.actors.length > 0 ? pattern.actors.join(', ') : 'unknown';
    lines.push(
      `${index + 1}. ${pattern.errorClass} (${ERROR_CLASS_LABELS[pattern.errorClass]}) — ${
        pattern.count
      } event${pattern.count === 1 ? '' : 's'} (first ${stamp(pattern.firstAt)}, last ${stamp(
        pattern.lastAt,
      )}); actors: ${actors}`,
    );
    for (const sample of pattern.samples) lines.push(`   sample: ${sample}`);
  });

  const runs = events
    .filter((event) => event.channel === 'agent_runs' || event.channel === 'task_runs')
    .slice(0, MAX_RECENT_RUNS);
  if (runs.length > 0) {
    lines.push('', `Recent failed runs (newest first, max ${MAX_RECENT_RUNS}):`);
    for (const run of runs) {
      lines.push(`- ${stamp(run.at)} · ${run.channel} · ${run.actor ?? 'unknown'} · ${run.message}`);
    }
  }

  return lines.join('\n');
}

async function safeLoad<T>(
  label: string,
  loader: () => Promise<T>,
  fallback: T,
  unavailable: string[],
): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    console.warn(
      '[agents/errors] read failed:',
      label,
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    unavailable.push(label);
    return fallback;
  }
}

function windowDays(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_WINDOW_DAYS;
  return Math.min(Math.max(Math.trunc(value), 1), MAX_WINDOW_DAYS);
}

/**
 * Собрать корпус ошибок за окно.
 *
 * Никогда не бросает: недоступный источник — это строка в `unavailable`, а не
 * упавший запуск агента. Каждый источник читается независимо, поэтому сбой
 * одного не обнуляет остальные.
 */
export async function fetchErrorCorpus(
  options: { days?: number; now?: Date } = {},
): Promise<ErrorCorpusResult> {
  const days = windowDays(options.days);
  const now = options.now ?? new Date();
  const tillIso = now.toISOString();
  const sinceMs = now.getTime() - days * DAY_MS;
  const fromIso = new Date(sinceMs).toISOString();

  try {
    const unavailable: string[] = [];
    const events: ErrorEvent[] = [];

    const [agents, tasks] = await Promise.all([
      safeLoad('agents', () => listAgents(), [], unavailable),
      safeLoad('tasks', () => listTasks(), [], unavailable),
    ]);

    const agentById: Record<string, string> = {};
    for (const agent of agents) agentById[agent.id] = agent.slug;

    const taskById: Record<string, string> = {};
    for (const task of tasks) {
      // `agentSlug` заполняется join-ом; в файловом режиме его нет — падаем на id.
      taskById[task.id] = task.agentSlug ?? task.agentId.slice(0, 8);
    }

    let actions: AdminActionRecord[] = [];
    if (await isSupabaseReady()) {
      actions = await safeLoad(
        'admin_actions',
        () => listAdminActions(ADMIN_ACTIONS_READ_LIMIT),
        [] as AdminActionRecord[],
        unavailable,
      );
    } else {
      // logSystemEvent в файловый лог не пишет — журнал ошибок существует
      // только в Supabase. Это не «ошибок нет», а «журнала нет».
      unavailable.push('admin_actions (пишется только в Supabase)');
    }

    for (const record of actions) {
      if (!isErrorAction(record.action)) continue;
      if (!(Date.parse(record.createdAt) >= sinceMs)) continue;

      const message = actionMessage(record);
      const entityId = record.entityId ?? '';
      const actor =
        record.action === 'llm_error'
          ? entityId || stringField(record.details, 'provider') || null
          : record.entityType === 'agent'
            ? (agentById[entityId] ?? `agent:${entityId.slice(0, 8)}`)
            : record.entityType === 'task'
              ? (taskById[entityId] ?? `task:${entityId.slice(0, 8)}`)
              : null;

      events.push({
        at: record.createdAt,
        channel: 'admin_actions',
        action: record.action,
        actor,
        message: normalizeErrorMessage(message),
        errorClass: classifyError(record.action, message),
      });
    }

    const agentRuns = await safeLoad(
      'agent_runs',
      () => listAgentRuns({ limit: RUNS_READ_LIMIT }),
      [] as AgentRun[],
      unavailable,
    );
    for (const run of agentRuns) {
      if (run.status !== 'failed' && run.status !== 'timeout') continue;
      if (!(Date.parse(run.createdAt) >= sinceMs)) continue;

      const message =
        run.error?.trim() ||
        (run.status === 'timeout' ? 'timeout: run exceeded the limit' : 'failed run without error text');

      events.push({
        at: run.createdAt,
        channel: 'agent_runs',
        action: `agent_run.${run.status}`,
        actor: agentById[run.agentId] ?? `agent:${run.agentId.slice(0, 8)}`,
        message: normalizeErrorMessage(message),
        errorClass: classifyError('agent.run_failed', message),
      });
    }

    const taskRuns = await safeLoad(
      'task_runs',
      () => listRuns({ limit: RUNS_READ_LIMIT }),
      [] as TaskRun[],
      unavailable,
    );
    for (const run of taskRuns) {
      if (run.status !== 'failed' && run.status !== 'timeout') continue;
      if (!(Date.parse(run.createdAt) >= sinceMs)) continue;

      const message =
        run.error?.trim() ||
        (run.status === 'timeout' ? 'timeout: task exceeded the limit' : 'failed run without error text');

      events.push({
        at: run.createdAt,
        channel: 'task_runs',
        action: `task_run.${run.status}`,
        actor: agentById[run.agentId] ?? `agent:${run.agentId.slice(0, 8)}`,
        message: normalizeErrorMessage(message),
        errorClass: classifyError('task.run_failed', message),
      });
    }

    const drafts = await safeLoad(
      'action_queue',
      () => listActionDrafts({ limit: RUNS_READ_LIMIT }),
      [] as AgentDraft[],
      unavailable,
    );
    for (const draft of drafts) {
      if (!draft.error) continue;
      if (!(Date.parse(draft.createdAt) >= sinceMs)) continue;

      events.push({
        at: draft.createdAt,
        channel: 'action_queue',
        action: 'action_queue.error',
        actor: draft.agentSlug || `agent:${draft.agentId.slice(0, 8)}`,
        message: normalizeErrorMessage(draft.error),
        errorClass: classifyError('action.execute_failed', draft.error),
      });
    }

    events.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));

    return {
      ok: true,
      digest: formatErrorCorpus(events, {
        days,
        fromIso,
        tillIso,
        unavailable,
      }),
      unavailable,
      events: events.length,
      // Группировка повторяется ещё раз внутри `formatErrorCorpus`: события уже
      // в памяти, поэтому второй проход дешевле, чем менять контракт форматтера.
      patterns: groupErrorPatterns(events),
    };
  } catch (error) {
    // Сюда попадаем только при неожиданной ошибке вне safeLoad: пусть агент
    // честно скажет «журнал недоступен», а не выдумает инциденты.
    const message = error instanceof Error ? error.message : 'unknown error';
    console.warn('[agents/errors] corpus read failed:', message.slice(0, 200));
    return { ok: false, error: message.slice(0, 300) };
  }
}
