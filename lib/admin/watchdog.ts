import { listAdminActions, logAdminAction } from '@/lib/admin/audit';
import * as store from '@/lib/agents/store';
import { listActionQueue } from '@/lib/agents/tools/action-tools';
import { CRO_STALE_DRAFT_HOURS } from '@/lib/cro/fetcher';
import { HUNTER_SLUG } from '@/lib/outreach/hunter';
import { countProspectsByStatus } from '@/lib/outreach/prospects';
import { pageUrl } from '@/lib/site';
import { escapeHtml } from '@/lib/telegram';
import { tbilisiDateKey } from '@/lib/widget-metrics';

/**
 * Agent Watchdog: три проверки «система жива» и одно сообщение в Telegram.
 *
 * Зачем отдельный модуль, а не ещё один блок `buildAdminOverview`: проверки
 * читают очередь действий, запуски агентов и журнал аудита — источники, которых
 * в обзоре клиентов нет. Обзор грузится на каждой странице админки, и тащить
 * туда лишние чтения ради баннера значило бы платить за него везде.
 *
 * Почему факты отдельно от правил: `deriveWatchdogStatus` — чистая функция от
 * готовых чисел, как `deriveCroAlert`. Правила проверяются тестом без базы и
 * без сети, а сбор фактов (`buildWatchdogStatus`) можно менять, не переписывая
 * тест на каждое новое чтение.
 *
 * Доставка — прямой `sendTelegram` (см. `/api/cron/watchdog`), **не** черновик в
 * Action Queue: очередь существует для того, чтобы человек одобрил сообщение
 * наружу, а алерт о собственном простое некому одобрять. Аудит отправки —
 * запись `watchdog_alert` в `admin_actions`; она же служит идемпотентностью.
 */

/* -------------------------------------------------------------------------- */
/* Константы                                                                  */
/* -------------------------------------------------------------------------- */

/** Сколько ждём сверх `next_run_at`, прежде чем считать задачу просроченной. */
export const WATCHDOG_OVERDUE_GRACE_MINUTES = 30;

/**
 * Запуск, висящий в `running`/`queued` дольше этого, — осиротевший: `runTask`
 * ограничивает обработчик 90 секундами, значит процесс умер посреди работы.
 */
export const WATCHDOG_STUCK_RUN_MINUTES = 5;

/** Окно «критических ошибок»: сутки, как у остальных сигналов админки. */
export const WATCHDOG_ERROR_WINDOW_HOURS = 24;

/**
 * Порог застоя очереди. Берём тот же, что у CRO: два баннера на одном экране не
 * должны называть разные пороги для одной и той же очереди.
 */
export const WATCHDOG_STALE_QUEUE_HOURS = CRO_STALE_DRAFT_HOURS;

/** С этого возраста молчания Hunter становится предупреждением. */
export const WATCHDOG_HUNTER_SILENCE_HOURS = 24;

/** А с этого — критикой: проспекты ждут, машина стоит. */
export const WATCHDOG_HUNTER_CRITICAL_HOURS = 48;

/** Критический застой очереди: столько же, сколько в правилах CRO. */
export const WATCHDOG_STALE_CRITICAL_COUNT = 3;
export const WATCHDOG_STALE_CRITICAL_HOURS = 72;

/** Сколько повторов читаем из журнала для идемпотентности и для ошибок. */
const ACTION_READ_LIMIT = 500;
const RUN_READ_LIMIT = 100;
const AGENT_RUN_READ_LIMIT = 50;

/** Сколько записей показываем в одном пункте: остальное — только счётчиком. */
const EVIDENCE_LIMIT = 3;

/** Действия журнала, которые считаются критической ошибкой системы. */
const ERROR_ACTIONS = ['llm_error', 'api_error', 'parser_error', 'action.execute_failed'] as const;

/** Действие аудита, которым помечаем отправленный алерт. */
export const WATCHDOG_ALERT_ACTION = 'watchdog_alert';

/* -------------------------------------------------------------------------- */
/* Типы                                                                       */
/* -------------------------------------------------------------------------- */

export const WATCHDOG_CHECK_IDS = ['overdue-tasks', 'stale-queue', 'critical-errors'] as const;
export type WatchdogCheckId = (typeof WATCHDOG_CHECK_IDS)[number];
export type WatchdogSeverity = 'ok' | 'warn' | 'red';

/** Подписи проверок для Telegram: заголовок пункта должен быть коротким. */
export const WATCHDOG_CHECK_LABELS: Record<WatchdogCheckId, string> = {
  'overdue-tasks': 'Задачи',
  'stale-queue': 'Очередь',
  'critical-errors': 'Ошибки',
};

export interface WatchdogItem {
  id: WatchdogCheckId;
  severity: WatchdogSeverity;
  /** Что именно не так, одной строкой: «3 задачи просрочены». */
  title: string;
  /** Доказательство: имена, возраст, текст ошибки. Пусто у `ok`. */
  evidence: string;
  /** Куда идти и что сделать. Пусто у `ok`. */
  hint: string;
}

export interface WatchdogStatus {
  /** День по Тбилиси: ключ идемпотентности «одно сообщение в сутки». */
  dateKey: string;
  checkedAt: string;
  status: WatchdogSeverity;
  /** Всегда три пункта в фиксированном порядке — UI и Telegram рисуют их же. */
  items: WatchdogItem[];
  /** Источники, которые не прочитались. Не роняют алерт, но видны в тексте. */
  warnings: string[];
  /** Готовый текст для Telegram (HTML, уже экранирован). */
  message: string;
}

export interface WatchdogOverdueTask {
  name: string;
  agentName: string;
  lateMinutes: number;
}

export interface WatchdogStuckRun {
  taskName: string;
  minutes: number;
}

export interface WatchdogErrorEntry {
  source: string;
  message: string;
  at: string;
}

export interface WatchdogQueueFacts {
  /** Сколько всего pending-черновиков. */
  pending: number;
  /** Сколько из них старше `WATCHDOG_STALE_QUEUE_HOURS`. */
  stale: number;
  /** Возраст самого старого из застоявшихся, часы. */
  oldestHours: number;
  /** Имена агентов, чьи черновики застоялись. */
  agents: string[];
}

/**
 * Hunter в алерте нужен не ради красоты: очередь может быть пустой не потому,
 * что всё одобрено, а потому что производитель черновиков не запускался.
 */
export interface WatchdogHunterFacts {
  name: string;
  /** Проспектов в статусе `new`: для них ещё не написан черновик. */
  waitingProspects: number;
  /** Часы с последнего запуска; `null` — не запускался ни разу. */
  lastRunHours: number | null;
}

export interface WatchdogInput {
  now: Date;
  overdueTasks: WatchdogOverdueTask[];
  stuckRuns: WatchdogStuckRun[];
  queue: WatchdogQueueFacts;
  /** `null` — сообщать не о чем: Hunter не нужен или проспектов нет. */
  hunter: WatchdogHunterFacts | null;
  /** До трёх записей для доказательства. */
  errors: WatchdogErrorEntry[];
  /** Полное число ошибок за окно: может быть больше, чем в `errors`. */
  errorCount: number;
  warnings: string[];
  /** Ссылка в админку для подписи сообщения. */
  adminUrl: string;
}

/* -------------------------------------------------------------------------- */
/* Вспомогательное                                                            */
/* -------------------------------------------------------------------------- */

const SEVERITY_RANK: Record<WatchdogSeverity, number> = { ok: 1, warn: 2, red: 3 };

const SEVERITY_EMOJI: Record<WatchdogSeverity, string> = { ok: '✅', warn: '⚠️', red: '🔴' };

/** Русские формы числительных: «1 задача», «2 задачи», «5 задач». */
function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function worstOf(severities: readonly WatchdogSeverity[]): WatchdogSeverity {
  return severities.reduce<WatchdogSeverity>(
    (acc, severity) => (SEVERITY_RANK[severity] > SEVERITY_RANK[acc] ? severity : acc),
    'ok',
  );
}

function hoursLabel(hours: number): string {
  return `${Math.max(1, Math.round(hours))} ч`;
}

/** Обрезаем длинные имена/тексты ошибок: сообщение должно остаться читаемым. */
function clip(value: string, limit = 160): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= limit ? clean : `${clean.slice(0, limit - 1)}…`;
}

function detailString(details: Record<string, unknown> | null, key: string): string {
  const value = details?.[key];
  return typeof value === 'string' ? value : '';
}

/* -------------------------------------------------------------------------- */
/* Правила (чистая функция)                                                   */
/* -------------------------------------------------------------------------- */

function tasksItem(input: WatchdogInput): WatchdogItem {
  const { overdueTasks, stuckRuns } = input;
  if (overdueTasks.length === 0 && stuckRuns.length === 0) {
    return {
      id: 'overdue-tasks',
      severity: 'ok',
      title: 'Просроченных задач нет',
      evidence: '',
      hint: '',
    };
  }

  // Осиротевший запуск — не «опоздание», а сломанное исполнение, поэтому сразу
  // критично; несколько просроченных задач — уже не случайность.
  const severity: WatchdogSeverity =
    stuckRuns.length > 0 || overdueTasks.length >= 3 ? 'red' : 'warn';

  const titles: string[] = [];
  if (overdueTasks.length > 0) {
    titles.push(
      `${overdueTasks.length} ${plural(overdueTasks.length, 'задача просрочена', 'задачи просрочены', 'задач просрочены')}`,
    );
  }
  if (stuckRuns.length > 0) {
    titles.push(
      `${stuckRuns.length} ${plural(stuckRuns.length, 'запуск завис', 'запуска зависли', 'запусков зависли')}`,
    );
  }

  const evidence: string[] = [];
  for (const task of overdueTasks.slice(0, EVIDENCE_LIMIT)) {
    evidence.push(
      `«${task.name}» (${task.agentName}) — ${Math.round(task.lateMinutes)} мин сверх окна`,
    );
  }
  for (const run of stuckRuns.slice(0, EVIDENCE_LIMIT)) {
    evidence.push(`завис «${run.taskName}» — ${Math.round(run.minutes)} мин`);
  }

  return {
    id: 'overdue-tasks',
    severity,
    title: titles.join(', '),
    evidence: evidence.join('; '),
    hint: 'Откройте «Задачи» и перезапустите задачу вручную или выключите её.',
  };
}

function queueItem(input: WatchdogInput): WatchdogItem {
  const { queue, hunter } = input;
  const silent =
    hunter !== null &&
    (hunter.lastRunHours === null || hunter.lastRunHours >= WATCHDOG_HUNTER_SILENCE_HOURS);

  if (queue.stale === 0 && !silent) {
    return {
      id: 'stale-queue',
      severity: 'ok',
      title: 'Очередь не застоялась',
      evidence: '',
      hint: '',
    };
  }

  const severity: WatchdogSeverity =
    queue.stale >= WATCHDOG_STALE_CRITICAL_COUNT ||
    queue.oldestHours >= WATCHDOG_STALE_CRITICAL_HOURS ||
    (hunter !== null && hunter.lastRunHours === null) ||
    (hunter?.lastRunHours ?? 0) >= WATCHDOG_HUNTER_CRITICAL_HOURS
      ? 'red'
      : 'warn';

  const titles: string[] = [];
  if (queue.stale > 0) {
    titles.push(
      `${queue.stale} ${plural(queue.stale, 'черновик ждёт', 'черновика ждут', 'черновиков ждут')} дольше ${WATCHDOG_STALE_QUEUE_HOURS} ч`,
    );
  }
  if (silent && hunter) {
    titles.push(
      hunter.lastRunHours === null
        ? `${hunter.name} ещё не запускался`
        : `${hunter.name} молчит ${hoursLabel(hunter.lastRunHours)}`,
    );
  }

  const evidence: string[] = [];
  if (queue.stale > 0) {
    const agents = queue.agents.length > 0 ? `; агенты: ${queue.agents.slice(0, EVIDENCE_LIMIT).join(', ')}` : '';
    evidence.push(`самый старый — ${hoursLabel(queue.oldestHours)}${agents}`);
    evidence.push(`всего pending: ${queue.pending}`);
  }
  if (silent && hunter) {
    evidence.push(
      `${hunter.waitingProspects} ${plural(hunter.waitingProspects, 'проспект ждёт', 'проспекта ждут', 'проспектов ждут')} первого сообщения`,
    );
  }

  const hints: string[] = [];
  if (queue.stale > 0) hints.push('Откройте «Очередь действий» и одобрите или отклоните черновики.');
  if (silent) hints.push('Запустите Hunter из карточки агента на вкладке «Агенты».');

  return {
    id: 'stale-queue',
    severity,
    title: titles.join(', '),
    evidence: evidence.join('; '),
    hint: hints.join(' '),
  };
}

function errorsItem(input: WatchdogInput): WatchdogItem {
  if (input.errorCount === 0) {
    return {
      id: 'critical-errors',
      severity: 'ok',
      title: `Ошибок за ${WATCHDOG_ERROR_WINDOW_HOURS} ч нет`,
      evidence: '',
      hint: '',
    };
  }

  const severity: WatchdogSeverity = input.errorCount >= 3 ? 'red' : 'warn';

  return {
    id: 'critical-errors',
    severity,
    title: `${input.errorCount} ${plural(input.errorCount, 'ошибка', 'ошибки', 'ошибок')} за ${WATCHDOG_ERROR_WINDOW_HOURS} ч`,
    evidence: input.errors
      .slice(0, EVIDENCE_LIMIT)
      .map((entry) => `${entry.source}: ${entry.message}`)
      .join('; '),
    hint: 'Откройте «Агенты» — в журнале аудита причина каждого провала.',
  };
}

/** Дата и время в Тбилиси: у алерта один часовой пояс — тот, в котором живёт админ. */
export function watchdogTimeLabel(now: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tbilisi',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
}

/**
 * Один текст и на удачный день, и на плохой.
 *
 * Тихий день тоже сообщается — «молчание» не должно означать «алерт сломался».
 * Поэтому зелёный статус отправляет одну строку-сердцебиение, а не пустоту.
 */
export function buildWatchdogMessage(
  input: Pick<WatchdogInput, 'now' | 'adminUrl'>,
  status: WatchdogSeverity,
  items: readonly WatchdogItem[],
  warnings: readonly string[],
): string {
  const lines: string[] = [
    `🐕 <b>${escapeHtml('Watchdog')}</b> · ${escapeHtml(watchdogTimeLabel(input.now))} (Тбилиси)`,
  ];

  if (status === 'ok') {
    lines.push('✅ Всё спокойно: задачи, очередь и ошибки чистые.');
  } else {
    for (const item of items) {
      if (item.severity === 'ok') continue;
      lines.push(
        `${SEVERITY_EMOJI[item.severity]} <b>${escapeHtml(WATCHDOG_CHECK_LABELS[item.id])}</b> — ${escapeHtml(clip(item.title))}`,
      );
      if (item.evidence) lines.push(`<i>${escapeHtml(clip(item.evidence, 320))}</i>`);
    }

    // Зелёные пункты называем одной строкой: админу важно знать, что проверено,
    // но не нужно три строки «всё хорошо» под тремя строками проблем.
    const passed = items.filter((item) => item.severity === 'ok').length;
    if (passed > 0) lines.push(`✅ Чисто: ${passed} из ${items.length}.`);
  }

  if (warnings.length > 0) {
    lines.push(`⚠️ Данные неполные: ${escapeHtml(clip(warnings[0], 220))}`);
  }

  lines.push(`Открыть админку: ${escapeHtml(input.adminUrl)}`);

  return lines.join('\n');
}

/** Три проверки → статус. Чистая функция: тест не читает ни базы, ни сети. */
export function deriveWatchdogStatus(input: WatchdogInput): WatchdogStatus {
  const items: WatchdogItem[] = [tasksItem(input), queueItem(input), errorsItem(input)];
  const status = worstOf(items.map((item) => item.severity));

  return {
    dateKey: tbilisiDateKey(input.now),
    checkedAt: input.now.toISOString(),
    status,
    items,
    warnings: input.warnings.slice(0, 3),
    message: buildWatchdogMessage(input, status, items, input.warnings.slice(0, 3)),
  };
}

/* -------------------------------------------------------------------------- */
/* Сбор фактов                                                                */
/* -------------------------------------------------------------------------- */

function warnText(label: string, error: unknown): string {
  const reason = error instanceof Error ? error.message.slice(0, 160) : 'неизвестная ошибка';
  return `${label}: ${reason}`;
}

/**
 * Читает три источника в одном проходе.
 *
 * Каждое чтение в своём `try`: упавшая очередь не должна скрывать просроченные
 * задачи. Пропавший источник становится `warning` и честно печатается в
 * сообщении — «не смог проверить» это тоже сигнал.
 */
export async function buildWatchdogStatus(now = new Date()): Promise<WatchdogStatus> {
  const warnings: string[] = [];
  const nowMs = now.getTime();

  let tasks: Awaited<ReturnType<typeof store.listTasks>> = [];
  let runs: Awaited<ReturnType<typeof store.listRuns>> = [];
  try {
    tasks = await store.listTasks();
  } catch (error) {
    warnings.push(warnText('Задачи не прочитаны', error));
  }
  try {
    runs = await store.listRuns({ limit: RUN_READ_LIMIT });
  } catch (error) {
    warnings.push(warnText('Запуски задач не прочитаны', error));
  }

  let pendingDrafts: Awaited<ReturnType<typeof listActionQueue>> = [];
  try {
    pendingDrafts = await listActionQueue('pending');
  } catch (error) {
    warnings.push(warnText('Очередь действий не прочитана', error));
  }

  let agents: Awaited<ReturnType<typeof store.listAgents>> = [];
  try {
    agents = await store.listAgents();
  } catch (error) {
    warnings.push(warnText('Агенты не прочитаны', error));
  }

  let agentRuns: Awaited<ReturnType<typeof store.listAgentRuns>> = [];
  try {
    agentRuns = await store.listAgentRuns({ limit: AGENT_RUN_READ_LIMIT });
  } catch (error) {
    warnings.push(warnText('Отчёты агентов не прочитаны', error));
  }

  let audit: Awaited<ReturnType<typeof listAdminActions>> = [];
  try {
    audit = await listAdminActions(ACTION_READ_LIMIT);
  } catch (error) {
    warnings.push(warnText('Журнал аудита не прочитан', error));
  }

  // --- Просроченные задачи -------------------------------------------------
  const graceMs = WATCHDOG_OVERDUE_GRACE_MINUTES * 60_000;
  const overdueTasks: WatchdogOverdueTask[] = tasks
    .filter((task) => task.enabled && task.schedule !== 'manual' && Boolean(task.nextRunAt))
    .map((task) => {
      const dueMs = Date.parse(task.nextRunAt as string);
      return {
        name: task.name,
        agentName: task.agentName || 'агент не указан',
        lateMinutes: Number.isFinite(dueMs) ? (nowMs - dueMs - graceMs) / 60_000 : 0,
      };
    })
    .filter((task) => task.lateMinutes > 0)
    .slice(0, 5);

  // --- Зависшие запуски ----------------------------------------------------
  const stuckMs = WATCHDOG_STUCK_RUN_MINUTES * 60_000;
  const stuckRuns: WatchdogStuckRun[] = runs
    .filter((run) => run.status === 'running' || run.status === 'queued')
    .map((run) => {
      const startedMs = Date.parse(run.startedAt || run.createdAt);
      return {
        taskName: run.taskName || run.taskId,
        minutes: Number.isFinite(startedMs) ? (nowMs - startedMs) / 60_000 : 0,
      };
    })
    .filter((run) => run.minutes > WATCHDOG_STUCK_RUN_MINUTES)
    .slice(0, 5);

  // --- Очередь действий ----------------------------------------------------
  const staleMs = WATCHDOG_STALE_QUEUE_HOURS * 3_600_000;
  const staleDrafts = pendingDrafts
    .map((draft) => {
      const createdMs = Date.parse(draft.createdAt);
      return {
        draft,
        hours: Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 3_600_000) : 0,
      };
    })
    .filter((row) => row.hours * 3_600_000 >= staleMs);

  const queue: WatchdogQueueFacts = {
    pending: pendingDrafts.length,
    stale: staleDrafts.length,
    oldestHours: staleDrafts.reduce((max, row) => Math.max(max, row.hours), 0),
    agents: Array.from(
      new Set(
        staleDrafts
          .map((row) => row.draft.agentName?.trim() || row.draft.agentSlug?.trim() || '')
          .filter(Boolean),
      ),
    ).slice(0, 3),
  };

  // --- Hunter --------------------------------------------------------------
  let hunter: WatchdogHunterFacts | null = null;
  const hunterAgent = agents.find((agent) => agent.slug === HUNTER_SLUG);
  if (hunterAgent) {
    let waitingProspects = 0;
    try {
      const counts = await countProspectsByStatus();
      waitingProspects = counts.new ?? 0;
    } catch (error) {
      warnings.push(warnText('Проспекты не прочитаны', error));
    }

    // Молчание Hunter важно только когда ему есть кого обрабатывать.
    if (waitingProspects > 0) {
      const lastRun = agentRuns.find((run) => run.agentId === hunterAgent.id);
      const lastMs = lastRun ? Date.parse(lastRun.createdAt) : Number.NaN;
      hunter = {
        name: hunterAgent.name,
        waitingProspects,
        lastRunHours: Number.isFinite(lastMs) ? Math.max(0, (nowMs - lastMs) / 3_600_000) : null,
      };
    }
  }

  // --- Критические ошибки --------------------------------------------------
  const windowStartMs = nowMs - WATCHDOG_ERROR_WINDOW_HOURS * 3_600_000;
  const inWindow = (iso: string): boolean => {
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) && parsed >= windowStartMs;
  };

  const errors: WatchdogErrorEntry[] = [];
  for (const run of runs) {
    if (run.status !== 'failed' && run.status !== 'timeout') continue;
    if (!inWindow(run.createdAt)) continue;
    errors.push({
      source: `задача «${run.taskName || run.taskId}»`,
      message: run.error || run.summary || (run.status === 'timeout' ? 'таймаут' : 'провал'),
      at: run.createdAt,
    });
  }
  for (const run of agentRuns) {
    if (run.status !== 'failed' && run.status !== 'timeout') continue;
    if (!inWindow(run.createdAt)) continue;
    const agentName = agents.find((agent) => agent.id === run.agentId)?.name || 'агент';
    errors.push({
      source: `отчёт «${agentName}»`,
      message: run.error || (run.status === 'timeout' ? 'таймаут' : 'провал'),
      at: run.createdAt,
    });
  }
  for (const action of audit) {
    if (!(ERROR_ACTIONS as readonly string[]).includes(action.action)) continue;
    if (!inWindow(action.createdAt)) continue;
    errors.push({
      source: detailString(action.details, 'provider') || action.action,
      // Провал исполнения действия уже назван своим кодом; текст берём из деталей.
      message:
        detailString(action.details, 'message') ||
        detailString(action.details, 'error') ||
        detailString(action.details, 'reason') ||
        action.action,
      at: action.createdAt,
    });
  }
  errors.sort((left, right) => right.at.localeCompare(left.at));

  return deriveWatchdogStatus({
    now,
    overdueTasks,
    stuckRuns,
    queue,
    hunter,
    errors: errors.slice(0, EVIDENCE_LIMIT),
    errorCount: errors.length,
    warnings: Array.from(new Set(warnings)).slice(0, 3),
    adminUrl: pageUrl('/admin'),
  });
}

/* -------------------------------------------------------------------------- */
/* Идемпотентность отправки                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Отправляли ли алерт уже сегодня.
 *
 * Проверяем журнал, а не файл-маркер: диск Render эфемерный, и после рестарта
 * маркер исчез бы вместе с контейнером — cron прислал бы второе сообщение за
 * день. В файловом режиме журнал лежит в `data/admin-actions.json` и ведёт себя
 * так же, поэтому локальная проверка совпадает с продовой.
 */
export async function watchdogAlreadySentToday(dateKey: string): Promise<boolean> {
  try {
    const actions = await listAdminActions(200);
    return actions.some(
      (action) =>
        action.action === WATCHDOG_ALERT_ACTION && action.details?.dateKey === dateKey,
    );
  } catch (error) {
    console.warn(
      '[watchdog] idempotency check failed:',
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/** Помечает день отправленным. Ошибка записи не должна отменять сам алерт. */
export async function markWatchdogSent(status: WatchdogStatus): Promise<void> {
  await logAdminAction({
    actor: 'watchdog',
    action: WATCHDOG_ALERT_ACTION,
    entityType: 'system',
    details: {
      dateKey: status.dateKey,
      status: status.status,
      items: status.items.map((item) => ({ id: item.id, severity: item.severity })),
      warnings: status.warnings,
    },
  });
}
