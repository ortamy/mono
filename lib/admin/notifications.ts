import { listAdminActions, type AdminActionRecord } from '@/lib/admin/audit';
import { listAgentRunHeaders, listAgents, listTasks, type AgentRunHeader } from '@/lib/agents/store';
import { storageMode } from '@/lib/store/supabase';

/**
 * Лента уведомлений админки: курируемая проекция журнала `admin_actions`.
 *
 * Зачем отдельный модуль, а не ещё один блок обзора. Журнал — это аудит: в нём
 * лежат и телеметрия (`llm_request`, `tool_call`), и демо-заполнение, и
 * ежедневное «watchdog жив». Для оператора это шум. Лента отвечает на вопрос
 * «что произошло и на что посмотреть», поэтому:
 *   • решение «показывать / молчать» принимает код (allowlist выше denylist),
 *     а не UI;
 *   • неизвестное действие не исчезает: оно попадает в ленту как `system/info`,
 *     чтобы новая запись в журнале не пропала из-за забытого маппинга;
 *   • тексты заголовков собирает клиент из `action`/`subject` и словаря
 *     `lib/admin-i18n.ts` — сервер остаётся языконезависимым (RU и EN выходят
 *     вместе).
 *
 * Про отчёты. `agent_runs` пишут три пути: роут запуска агента (он же пишет
 * `agent.run` в журнал), оркестратор (пишет только `orchestrator.approved`) и
 * демо-заполнение. Поэтому лента дочитывает шапки `agent_runs` и добавляет те
 * прогоны, у которых нет парной записи журнала (дедуп по `details.runId`), —
 * иначе отчёты оркестратора не появились бы нигде.
 *
 * Честность данных. Системные события (`llm_error`, `hitl_escalation`,
 * `payments_dunning`) пишутся только в Supabase (`logSystemEvent`), в файловом
 * режиме их нет вовсе. Лента не имеет права рисовать «всё тихо» вместо
 * «источник недоступен», поэтому отдаёт `missingSystemEvents` и `unavailable`,
 * а интерфейс печатает их словами.
 *
 * Модуль серверный: читает стор и журнал (node:fs/Supabase). Клиент получает
 * только типы — `import type`.
 */

/* -------------------------------------------------------------------------- */
/* Типы                                                                       */
/* -------------------------------------------------------------------------- */

/** Вкладки, на которые уведомление может позвать. Подмножество `AdminTabId`. */
export const NOTIFICATION_TABS = [
  'overview',
  'leads',
  'clients',
  'tasks',
  'agents',
  'actions',
  'dialogs',
  'payments',
  'partners',
  'analytics',
  'promptbooks',
] as const;
export type NotificationTab = (typeof NOTIFICATION_TABS)[number];

export const NOTIFICATION_KINDS = [
  'report',
  'task',
  'queue',
  'hitl',
  'error',
  'money',
  'admin',
  'system',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const NOTIFICATION_SEVERITIES = ['error', 'warn', 'info', 'success'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export interface AdminNotification {
  /** Стабильный id: `admin_actions:<uuid>` или `agent_runs:<uuid>`. */
  id: string;
  /** ISO-время события, формат сервера — клиент не пересчитывает его в свой. */
  at: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  /** Сырое действие журнала: по нему клиент выбирает заголовок из словаря. */
  action: string;
  /** Человеческое имя (задача, агент, клиент), уже разрешённое на сервере. */
  subject: string | null;
  /** Плоский текст ошибки/причины, обрезанный; HTML сюда не попадает. */
  detail: string | null;
  agentName: string | null;
  agentSlug: string | null;
  /** Куда ведёт строка; `null` — уведомление без перехода. */
  target: NotificationTab | null;
  entityId: string | null;
}

export interface AdminNotificationsFeed {
  notifications: AdminNotification[];
  generatedAt: string;
  storage: 'supabase' | 'file';
  /** Системные события пишутся только в Supabase — в файловом режиме их нет. */
  missingSystemEvents: boolean;
  /** Источники, которые не прочитались: причина вместо тишины. */
  unavailable: string[];
}

/** Разрешённые имена агентов/задач: два чтения вместо join-а на каждую строку. */
export interface NotificationLookup {
  agentsById: Map<string, { name: string; slug: string }>;
  tasksById: Map<string, { name: string; agentId: string }>;
}

/* -------------------------------------------------------------------------- */
/* Константы отбора                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Телеметрия. Эти действия пишутся на каждый вызов модели/инструмента и в
 * ленте утопили бы события, на которые оператор действительно реагирует.
 * Метрики их считают — лента не показывает.
 */
const TELEMETRY_ACTIONS = new Set(['llm_request', 'tool_call', 'parser_scan']);

/** Служебное: демо-заполнение стенда и «хорошая» оценка отчёта. */
const SILENT_ACTIONS = new Set(['demo.seed', 'agent.feedback_positive']);

/** Потолок текста ошибки: полные ответы провайдеров бывают на килобайты. */
const DETAIL_LIMIT = 200;

const MIN_LIMIT = 1;
const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 100;

/** Сколько действий журнала читаем на одну строку ленты: отбор идёт после чтения. */
const ACTION_READ_FACTOR = 4;

/* -------------------------------------------------------------------------- */
/* Вспомогательное                                                            */
/* -------------------------------------------------------------------------- */

function clip(value: string, limit = DETAIL_LIMIT): string | null {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clean.length <= limit ? clean : `${clean.slice(0, limit - 1)}…`;
}

/** `actor: 'agent:<uuid>'` — единственное место, где журнал называет агента. */
function agentFromActor(
  actor: string,
  agentsById: NotificationLookup['agentsById'],
): { name: string; slug: string } | null {
  if (!actor.startsWith('agent:')) return null;
  return agentsById.get(actor.slice('agent:'.length)) ?? null;
}

/** Детали журнала — `Record<string, unknown>`: читаем только строки/числа. */
function textField(details: Record<string, unknown> | null, key: string): string {
  const value = details?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

function numberField(details: Record<string, unknown> | null, key: string): number {
  const value = details?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/* -------------------------------------------------------------------------- */
/* Маппинг одного действия                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Одно событие журнала → уведомление. `null` — событие осознанно не показываем
 * (телеметрия, зелёный watchdog, сверка без чисел, демо-заполнение).
 *
 * Чистая функция: тест не читает ни базы, ни сети.
 */
export function toNotification(
  row: AdminActionRecord,
  lookup: NotificationLookup,
): AdminNotification | null {
  const action = row.action;
  if (TELEMETRY_ACTIONS.has(action) || SILENT_ACTIONS.has(action)) return null;

  const details = row.details ?? {};
  const task =
    row.entityType === 'task' && row.entityId ? lookup.tasksById.get(row.entityId) : undefined;
  const entityAgent =
    row.entityType === 'agent' && row.entityId
      ? lookup.agentsById.get(row.entityId)
      : undefined;
  const taskAgent = task ? lookup.agentsById.get(task.agentId) : undefined;
  const agent = entityAgent ?? agentFromActor(row.actor, lookup.agentsById) ?? taskAgent ?? null;

  const base = {
    id: `admin_actions:${row.id}`,
    at: row.createdAt,
    action,
    agentName: agent?.name ?? null,
    agentSlug: agent?.slug ?? null,
    entityId: row.entityId,
  };

  switch (action) {
    case 'task.run':
      return {
        ...base,
        kind: 'task',
        severity: 'success',
        subject: task?.name ?? null,
        detail: null,
        target: 'tasks',
      };
    case 'task.run_failed':
      return {
        ...base,
        kind: 'task',
        severity: 'error',
        subject: task?.name ?? null,
        detail: clip(textField(details, 'error')),
        target: 'tasks',
      };

    case 'agent.run':
      return {
        ...base,
        kind: 'report',
        // `value_generated` в деталях: отчёт без новой ценности — информация, не успех.
        severity: details.valueGenerated === true ? 'success' : 'info',
        subject: null,
        detail: null,
        target: 'agents',
      };
    case 'agent.run_failed':
      return {
        ...base,
        kind: 'report',
        severity: 'error',
        subject: null,
        detail: clip(textField(details, 'error')),
        target: 'agents',
      };
    case 'agent.feedback_negative':
      return {
        ...base,
        kind: 'report',
        severity: 'warn',
        subject: null,
        detail: null,
        target: 'agents',
      };

    case 'action.draft':
      return {
        ...base,
        kind: 'queue',
        severity: 'info',
        subject: null,
        detail: null,
        target: 'actions',
      };
    case 'action.execute':
      return {
        ...base,
        kind: 'queue',
        severity: 'success',
        subject: null,
        detail: null,
        target: 'actions',
      };
    case 'action.execute_failed':
      return {
        ...base,
        kind: 'queue',
        severity: 'error',
        subject: null,
        detail: clip(textField(details, 'error')),
        target: 'actions',
      };
    case 'action.reject':
      return {
        ...base,
        kind: 'queue',
        severity: 'info',
        subject: null,
        detail: clip(textField(details, 'reason')),
        target: 'actions',
      };

    case 'orchestrator.awaiting_approval':
      return {
        ...base,
        kind: 'system',
        severity: 'warn',
        subject: clip(textField(details, 'goal')),
        detail: null,
        target: 'agents',
      };
    case 'orchestrator.approved':
    case 'orchestrator.rejected':
      return {
        ...base,
        kind: 'system',
        severity: 'info',
        subject: clip(textField(details, 'goal')),
        detail: null,
        target: 'agents',
      };

    case 'hitl_escalation':
      return {
        ...base,
        kind: 'hitl',
        severity: 'warn',
        subject: clip(textField(details, 'client')),
        detail: clip(textField(details, 'reason') || textField(details, 'message')),
        target: 'dialogs',
      };
    case 'hitl_reply':
    case 'hitl_closed':
      return {
        ...base,
        kind: 'hitl',
        severity: 'info',
        subject: null,
        detail: null,
        target: 'dialogs',
      };

    case 'llm_error':
      return {
        ...base,
        kind: 'error',
        severity: 'error',
        subject: clip(textField(details, 'provider')),
        detail: clip(textField(details, 'message')),
        target: 'analytics',
      };

    case 'llm_fallback':
      return {
        ...base,
        kind: 'system',
        severity: 'info',
        subject: clip(textField(details, 'to')),
        detail: clip(textField(details, 'reason')),
        target: 'analytics',
      };

    case 'llm_provider_recovered':
      return {
        ...base,
        kind: 'system',
        severity: 'success',
        subject: clip(textField(details, 'provider')),
        detail: null,
        target: 'analytics',
      };

    case 'plan_activated':
      return {
        ...base,
        kind: 'money',
        severity: 'success',
        // e-mail приходит не из всех писателей: без него заголовок остаётся общим.
        subject: clip(textField(details, 'email')),
        detail: null,
        target: 'payments',
      };
    case 'dashboard_tier_set':
      return {
        ...base,
        kind: 'admin',
        severity: 'info',
        subject: null,
        detail: null,
        target: 'clients',
      };
    case 'intelligence_level_set':
      return {
        ...base,
        kind: 'admin',
        severity: 'info',
        // Уровень — продуктовое решение, не деньги: карточка не должна
        // выглядеть как активация тарифа, но и терять её в общем потоке нельзя.
        subject: clip(textField(details, 'to')),
        detail: null,
        target: 'clients',
      };
    case 'account_blocked':
      return {
        ...base,
        kind: 'admin',
        severity: 'warn',
        subject: clip(textField(details, 'email')),
        detail: clip(textField(details, 'reason')),
        target: 'clients',
      };
    case 'account_unblocked':
      return {
        ...base,
        kind: 'admin',
        severity: 'info',
        subject: clip(textField(details, 'email')),
        detail: null,
        target: 'clients',
      };
    case 'lead_updated':
      return {
        ...base,
        kind: 'admin',
        severity: 'info',
        subject: null,
        detail: null,
        target: 'leads',
      };
    case 'partner_paid':
      return {
        ...base,
        kind: 'money',
        severity: 'success',
        subject: null,
        detail: null,
        target: 'partners',
      };

    case 'promptbook_run':
    case 'promptbook_file_upload':
    case 'promptbook_file_delete':
      return {
        ...base,
        kind: 'admin',
        severity: 'info',
        subject: null,
        detail: null,
        target: 'promptbooks',
      };

    case 'payments_dunning':
      // Ежедневная сверка с нулём — это heartbeat, а не событие: не показываем.
      if (numberField(details, 'total') <= 0) return null;
      return {
        ...base,
        kind: 'money',
        severity: 'warn',
        subject: null,
        detail: null,
        target: 'payments',
      };

    case 'watchdog_alert':
      // Зелёный день Watchdog тоже пишет строку — в ленте это шум раз в сутки.
      if (textField(details, 'status') === 'ok') return null;
      return {
        ...base,
        kind: 'system',
        severity: textField(details, 'status') === 'red' ? 'error' : 'warn',
        subject: null,
        detail: null,
        // Смысл алерта — баннер на «Обзоре»; туда и ведём.
        target: 'overview',
      };

    default:
      // Неизвестное действие не теряем: новая запись журнала должна быть видна,
      // даже если маппинг ещё не обновили.
      return {
        ...base,
        kind: 'system',
        severity: 'info',
        subject: null,
        detail: null,
        target: null,
      };
  }
}

/* -------------------------------------------------------------------------- */
/* Сборка ленты (чистая часть)                                                 */
/* -------------------------------------------------------------------------- */

/** Прогон агента без парной записи `agent.run` — отчёт, который иначе не виден. */
function fromAgentRun(
  run: AgentRunHeader,
  agentsById: NotificationLookup['agentsById'],
): AdminNotification | null {
  // «running» — не результат; отдельного события для него нет.
  if (run.status === 'running') return null;

  const agent = agentsById.get(run.agentId) ?? null;
  const failed = run.status === 'failed' || run.status === 'timeout';

  return {
    id: `agent_runs:${run.id}`,
    at: run.createdAt,
    kind: 'report',
    severity: failed ? 'error' : run.valueGenerated ? 'success' : 'info',
    action: failed ? 'agent.run_failed' : 'agent.run',
    subject: null,
    detail: failed ? clip(run.error ?? '') : null,
    agentName: agent?.name ?? null,
    agentSlug: agent?.slug ?? null,
    target: 'agents',
    entityId: run.agentId,
  };
}

/**
 * Действия + прогоны → одна лента, новые сверху.
 *
 * Дедуп по `details.runId`: роут запуска агента пишет и `agent_runs`, и
 * `agent.run`, поэтому без него каждый прямой запуск появился бы дважды.
 * Чистая функция — тестируется без базы и часов.
 */
export function mergeNotifications(input: {
  actions: readonly AdminActionRecord[];
  runs: readonly AgentRunHeader[];
  lookup: NotificationLookup;
  limit: number;
}): AdminNotification[] {
  const { actions, runs, lookup, limit } = input;
  const auditedRunIds = new Set<string>();

  const fromActions: AdminNotification[] = [];
  for (const row of actions) {
    const runId = textField(row.details, 'runId');
    if (runId) auditedRunIds.add(runId);
    const mapped = toNotification(row, lookup);
    if (mapped) fromActions.push(mapped);
  }

  const fromRuns: AdminNotification[] = [];
  for (const run of runs) {
    if (auditedRunIds.has(run.id)) continue;
    const mapped = fromAgentRun(run, lookup.agentsById);
    if (mapped) fromRuns.push(mapped);
  }

  return [...fromActions, ...fromRuns]
    .sort((left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id))
    .slice(0, Math.min(Math.max(limit, MIN_LIMIT), MAX_LIMIT));
}

/* -------------------------------------------------------------------------- */
/* Сборка ленты (чтение источников)                                           */
/* -------------------------------------------------------------------------- */

async function readOr<T>(
  label: string,
  read: () => Promise<T>,
  fallback: T,
  unavailable: string[],
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    unavailable.push(label);
    console.warn(
      '[admin/notifications] read failed:',
      error instanceof Error ? error.message : error,
    );
    return fallback;
  }
}

/**
 * Лента уведомлений для вкладки админки.
 *
 * Никогда не бросает: упавший источник становится `unavailable`, а остальные
 * события показываются. Максимум ограничен `MAX_LIMIT` — лента не заменяет
 * журнал аудита, ей хватает последних двух сотен событий.
 */
export async function buildNotifications(limit = DEFAULT_LIMIT): Promise<AdminNotificationsFeed> {
  const normalized = Number.isFinite(limit) ? Math.trunc(limit) : DEFAULT_LIMIT;
  const safeLimit = Math.min(Math.max(normalized, MIN_LIMIT), MAX_LIMIT);
  const unavailable: string[] = [];

  const [actions, agents, tasks, runs, storage] = await Promise.all([
    readOr(
      'журнал аудита',
      () => listAdminActions(Math.max(safeLimit * ACTION_READ_FACTOR, 200)),
      [] as AdminActionRecord[],
      unavailable,
    ),
    readOr('агенты', () => listAgents(), [], unavailable),
    readOr('задачи', () => listTasks(), [], unavailable),
    readOr(
      'отчёты агентов',
      () => listAgentRunHeaders(Math.max(safeLimit, DEFAULT_LIMIT)),
      [] as AgentRunHeader[],
      unavailable,
    ),
    storageMode().catch(() => 'file' as const),
  ]);

  const lookup: NotificationLookup = {
    agentsById: new Map(agents.map((agent) => [agent.id, { name: agent.name, slug: agent.slug }])),
    tasksById: new Map(tasks.map((task) => [task.id, { name: task.name, agentId: task.agentId }])),
  };

  return {
    notifications: mergeNotifications({ actions, runs, lookup, limit: safeLimit }),
    generatedAt: new Date().toISOString(),
    storage,
    missingSystemEvents: storage === 'file',
    unavailable: Array.from(new Set(unavailable)),
  };
}
