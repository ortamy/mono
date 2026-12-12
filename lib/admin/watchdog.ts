import { listAdminActions, logAdminAction } from '@/lib/admin/audit';
import {
  hoursSinceLastServiceCheck,
  serviceChecksStaleWarning,
} from '@/lib/admin/service-checks';
import * as store from '@/lib/agents/store';
import { listActionQueue } from '@/lib/agents/tools/action-tools';
import { CRO_STALE_DRAFT_HOURS } from '@/lib/cro/fetcher';
import { classifyLlmFailure, type LlmFailureKind } from '@/lib/llm/failures';
import { HUNTER_SLUG } from '@/lib/outreach/hunter';
import { countProspectsByStatus } from '@/lib/outreach/prospects';
import { pageUrl } from '@/lib/site';
import { escapeHtml } from '@/lib/telegram';
import { ADMIN_TAB_LABELS, adminTabUrl, tgLink, type AdminTab } from '@/lib/telegram-links';
import { tbilisiDateKey } from '@/lib/widget-metrics';
import {
  loadProviderHealth,
  type ProviderHealth,
} from './watchdog-providers';
import {
  loadAgentDowntime,
  WATCHDOG_AGENT_DOWNTIME_CRITICAL_HOURS,
  WATCHDOG_AGENT_DOWNTIME_WARN_HOURS,
  WATCHDOG_DOWNTIME_WINDOW_DAYS,
  type AgentDowntimeEntry,
} from './watchdog-downtime';

/**
 * Agent Watchdog: пять проверок «система жива» и одно сообщение в Telegram.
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
 *
 * Честность важнее красоты: «нет данных» никогда не печатается как «всё
 * хорошо», а исчезновение агента из снимка — как «восстановлено».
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

/**
 * С какого возраста «не запускался» — это долг, а не авария.
 *
 * Красный цвет означает «сломалось и требует человека сейчас». Если Hunter
 * молчит 38 дней, а оператор ничего не делает, ежедневный красный (и его копия
 * основателю) перестаёт работать: канал привыкает к тревоге. Такие случаи
 * остаются в сводке с точным возрастом, но переходят в план (warn).
 */
export const WATCHDOG_CHRONIC_DAYS = 7;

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

export const WATCHDOG_CHECK_IDS = [
  'overdue-tasks',
  'stale-queue',
  'critical-errors',
  'llm-providers',
  'agent-downtime',
] as const;
export type WatchdogCheckId = (typeof WATCHDOG_CHECK_IDS)[number];
export type WatchdogSeverity = 'ok' | 'warn' | 'red';

/** Подписи проверок для Telegram: заголовок пункта должен быть коротким. */
export const WATCHDOG_CHECK_LABELS: Record<WatchdogCheckId, string> = {
  'overdue-tasks': 'Задачи',
  'stale-queue': 'Очередь',
  'critical-errors': 'Ошибки',
  'llm-providers': 'Провайдеры LLM',
  'agent-downtime': 'Простой агентов',
};

/**
 * Куда ведёт ссылка пункта: вкладка админки, где проблему закрывают.
 *
 * Одно место правды: и ежедневный дайджест, и инциденты берут ссылку отсюда,
 * поэтому ссылка не может разъехаться между двумя сообщениями.
 */
const CHECK_TABS: Record<WatchdogCheckId, AdminTab> = {
  'overdue-tasks': 'tasks',
  'stale-queue': 'actions',
  'critical-errors': 'agents',
  'llm-providers': 'agents',
  'agent-downtime': 'agents',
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
  /**
   * Вкладка админки для прямой ссылки в Telegram.
   *
   * Правило знает, где оператор реально закроет проблему; без этого поля
   * сообщение вело на общий `/admin/`, и человек искал вкладку сам.
   */
  tab?: AdminTab;
}

export interface WatchdogStatus {
  /** День по Тбилиси: ключ идемпотентности «одно сообщение в сутки». */
  dateKey: string;
  checkedAt: string;
  status: WatchdogSeverity;
  /** Всегда пять пунктов в фиксированном порядке — UI и Telegram рисуют их же. */
  items: WatchdogItem[];
  /** Источники, которые не прочитались. Не роняют алерт, но видны в тексте. */
  warnings: string[];
  /** Готовый текст для Telegram (HTML, уже экранирован). */
  message: string;
  /** Ссылка в админку: нужна и сообщению, и inline-кнопкам. */
  adminUrl: string;
  /** Здоровье провайдеров LLM: для баннера, ленты и Telegram-кнопок. */
  providers: ProviderHealth[];
  /** Простой агентов: для баннера и ленты. */
  downtime: AgentDowntimeEntry[];
  /** Критические события, доставляемые вне суточного дайджеста. */
  incidents: WatchdogIncident[];
}

/**
 * Инцидент — то, о чём нельзя ждать до 09:00 следующего дня.
 *
 * `key` стабилен между запусками: по нему хранится отметка «уже отправляли»
 * и решается, ухудшилось ли событие (warn → red).
 */
export interface WatchdogIncident {
  key: string;
  /**
   * Любая из пяти проверок: инциденты сейчас приходят только от провайдеров и
   * простоя агентов, но пропущенный дайджест (`digest:missing`) тоже инцидент и
   * подписывается своей проверкой.
   */
  checkId: WatchdogCheckId;
  severity: Extract<WatchdogSeverity, 'warn' | 'red'>;
  title: string;
  hint: string;
}

/** Повтор одного и того же инцидента — не чаще, чем раз в четыре часа. */
export const WATCHDOG_INCIDENT_REPEAT_HOURS = 4;
/** Действие журнала, которым помечаем отправленный инцидент. */
export const WATCHDOG_INCIDENT_ACTION = 'watchdog_incident';

/** Отметка последней отправки инцидента: читается из `admin_actions`. */
export interface WatchdogIncidentMark {
  key: string;
  severity: Extract<WatchdogSeverity, 'warn' | 'red'>;
  sentAt: string;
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
  /**
   * Класс отказа LLM, если он известен писателю события.
   *
   * До этого поле не существовало, и в алерте «402 — кончился баланс» и
   * «5xx — провайдер лежит» выглядели одинаково: только свободным текстом.
   */
  kind?: LlmFailureKind;
  /** HTTP-статус провайдера: в Telegram показываем `[402]`. */
  status?: number;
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
  /** Здоровье провайдеров: пустой массив — проверка выключена (нет ключей). */
  providers: ProviderHealth[];
  /** Простой агентов: пустой массив — активных агентов нет. */
  agentsDowntime: AgentDowntimeEntry[];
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

/** Возраст для человека: часы до двух суток, дальше дни. */
function ageLabel(hours: number): string {
  if (hours >= 48) return `${Math.max(1, Math.round(hours / 24))} дн`;
  return hoursLabel(hours);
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

/** Числовое поле деталей: статус провайдера приходит только числом. */
function detailNumber(details: Record<string, unknown> | null, key: string): number | undefined {
  const value = details?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Известный класс отказа из свободного текста: для упавших прогонов без деталей. */
function failureKindOf(message: string): { kind?: LlmFailureKind; status?: number } {
  const failure = classifyLlmFailure(message);
  return {
    ...(failure.kind !== 'unknown' ? { kind: failure.kind } : {}),
    ...(typeof failure.status === 'number' ? { status: failure.status } : {}),
  };
}

/**
 * Строка доказательства: `отчёт «X» [402]: …` или `llm_error (rate_limit): …`.
 *
 * Статус важнее класса: оператор мгновенно читает «402» как «нет денег»,
 * а `credits` требует ещё одного шага перевода.
 */
function errorEvidence(entry: WatchdogErrorEntry): string {
  const tag =
    typeof entry.status === 'number'
      ? ` [${entry.status}]`
      : entry.kind && entry.kind !== 'unknown'
        ? ` (${entry.kind})`
        : '';
  return `${entry.source}${tag}: ${entry.message}`;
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
    tab: 'tasks',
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

  /**
   * «Hunter ни разу не запускался» — это незакрытая настройка, а не регресс,
   * поэтому warn, а не red. Иначе один и тот же незапущенный агент держал
   * ежедневный дайджест красным месяцами, и красный цвет перестал что-либо
   * значить (в проде: 42 дня подряд, при пустой очереди).
   *
   * Та же логика для долгого молчания: острее WATCHDOG_CHRONIC_DAYS суток —
   * это долг, он остаётся в сводке с точным возрастом, но не будит основателя.
   */
  const silenceHours = hunter?.lastRunHours ?? 0;
  const chronic = silenceHours > WATCHDOG_CHRONIC_DAYS * 24;
  const severity: WatchdogSeverity =
    queue.stale >= WATCHDOG_STALE_CRITICAL_COUNT ||
    queue.oldestHours >= WATCHDOG_STALE_CRITICAL_HOURS ||
    (!chronic && silenceHours >= WATCHDOG_HUNTER_CRITICAL_HOURS)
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
        : `${hunter.name} молчит ${ageLabel(hunter.lastRunHours)}`,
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
    tab: 'actions',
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
      .map(errorEvidence)
      .join('; '),
    hint: 'Откройте «Агенты» — в журнале аудита причина каждого провала.',
    tab: 'agents',
  };
}

/** Человеческая причина падения провайдера: из класса отказа, не из текста. */
export function providerStateLabel(provider: ProviderHealth): string {
  if (provider.state === 'degraded') return 'сбои, но отвечает';
  if (provider.state !== 'down') return 'неизвестно';
  switch (provider.lastKind) {
    case 'credits':
      return 'нет баланса (402)';
    case 'auth':
      return 'ключ не принят (401/403)';
    case 'rate_limit':
      return 'лимит запросов (429)';
    case 'unavailable':
      return 'недоступен (5xx)';
    case 'timeout':
      return 'таймаут ответа';
    default:
      return 'отказ без классификации';
  }
}

function providerEvidence(provider: ProviderHealth): string {
  const age =
    provider.hoursSinceOk === null
      ? 'успехов не было'
      : `${ageLabel(provider.hoursSinceOk)} без успеха`;
  const kind = provider.lastKind ? `; ${provider.lastKind}` : '';
  return `${provider.label} — ${age}${kind}`;
}

/**
 * Провайдеры LLM: отдельная проверка, а не строка внутри «Ошибок».
 *
 * Без неё красный Watchdog мог означать и очередь, и баланс, а оператор всё
 * равно шёл читать логи. Здесь статус даёт прямой ответ «кто и почему».
 */
function providersItem(input: WatchdogInput): WatchdogItem {
  const configured = input.providers.filter((provider) => provider.configured);
  if (configured.length === 0) {
    return {
      id: 'llm-providers',
      severity: 'ok',
      title: 'LLM-провайдеры не настроены',
      evidence: '',
      hint: '',
    };
  }

  const down = configured.filter((provider) => provider.state === 'down');
  const degraded = configured.filter((provider) => provider.state === 'degraded');
  /**
   * Бесплатный резерв молчит, пока платные ключи живы, — это его нормальное
   * состояние, а не «провайдер не вызывался». Иначе каждый день без деградации
   * Watchdog показывал бы warn про резерв. Отказ или деградацию самого резерва
   * (`down`/`degraded`) по-прежнему видно и алертится.
   */
  const unknown = configured.filter(
    (provider) => provider.state === 'unknown' && provider.provider !== 'free_fallback',
  );

  if (down.length === 0 && degraded.length === 0) {
    if (unknown.length === 0) {
      return {
        id: 'llm-providers',
        severity: 'ok',
        title: 'Все провайдеры отвечают',
        evidence: '',
        hint: '',
      };
    }
    /**
     * «Нет вызовов» — не «всё хорошо».
     *
     * Раньше эта ветка возвращала ok с припиской в evidence, и дайджест
     * месяцам писал «Все провайдеры отвечают», хотя агенты не вызывали LLM
     * вовсе (в проде: 12 дней без единого прогона). Тишина должна читаться как
     * «неизвестно», а не как зелёный статус.
     */
    return {
      id: 'llm-providers',
      severity: 'warn',
      title: `${unknown.length} ${plural(unknown.length, 'провайдер не вызывался', 'провайдера не вызывались', 'провайдеров не вызывались')}`,
      evidence: unknown.slice(0, EVIDENCE_LIMIT).map(providerEvidence).join('; '),
      hint: 'Проверьте баланс и ключи: «тишина» у провайдера не значит «работает».',
      tab: 'agents',
    };
  }

  const severity: WatchdogSeverity = down.length > 0 ? 'red' : 'warn';
  const titles = [
    ...down.map((provider) => `${provider.label}: ${providerStateLabel(provider)}`),
    ...(degraded.length > 0
      ? [
          `${degraded.length} ${plural(degraded.length, 'провайдер сбоит', 'провайдера сбоят', 'провайдеров сбоят')}`,
        ]
      : []),
  ];

  const evidence = configured
    .filter((provider) => provider.state === 'down' || provider.state === 'degraded')
    .slice(0, EVIDENCE_LIMIT)
    .map(providerEvidence)
    .join('; ');

  return {
    id: 'llm-providers',
    severity,
    title: titles.join(', '),
    evidence,
    hint:
      severity === 'red'
        ? 'Пополните баланс упавшего провайдера (кнопка в Telegram) или смените ключ; агенты идут на резерве.'
        : 'Проверьте лимиты и статус провайдера: успехи есть, но сбои повторяются.',
    tab: 'agents',
  };
}

/**
 * Простой агентов: «работа стоит N часов» и отдельно «агент не запускался».
 *
 * Две разные новости. Первая — сломанное исполнение (red). Вторая — незакрытое
 * расписание или забытый агент: показываем, но не красим день в красный, иначе
 * мёртвый месяц назад агент делает тревогу вечной и перестаёт читаться.
 */
function downtimeItem(input: WatchdogInput): WatchdogItem {
  const unhealthy = input.agentsDowntime.filter((entry) => entry.state !== 'ok');
  if (unhealthy.length === 0) {
    return {
      id: 'agent-downtime',
      severity: 'ok',
      title: 'Простоя агентов нет',
      evidence: '',
      hint: '',
    };
  }

  const red = unhealthy.filter((entry) => entry.state === 'red');
  const stale = unhealthy.filter((entry) => entry.stale);
  const broken = unhealthy.filter((entry) => !entry.stale);
  const severity: WatchdogSeverity = red.length > 0 ? 'red' : 'warn';

  const titles: string[] = [];
  if (broken.length > 0) {
    const threshold =
      red.length > 0
        ? WATCHDOG_AGENT_DOWNTIME_CRITICAL_HOURS
        : WATCHDOG_AGENT_DOWNTIME_WARN_HOURS;
    titles.push(
      `${broken.length} ${plural(broken.length, 'агент', 'агента', 'агентов')} без результата дольше ${threshold} ч`,
    );
  }
  if (stale.length > 0) {
    titles.push(
      `${stale.length} ${plural(stale.length, 'агент не запускался', 'агента не запускались', 'агентов не запускались')} ${WATCHDOG_DOWNTIME_WINDOW_DAYS} дн`,
    );
  }

  const evidence = unhealthy
    .slice(0, EVIDENCE_LIMIT)
    .map((entry) => {
      if (entry.stale) {
        return entry.hoursSinceSuccess === null
          ? `${entry.name} — не запускался ни разу`
          : `${entry.name} — последний успех ${ageLabel(entry.hoursSinceSuccess)} назад`;
      }
      const age =
        entry.hoursSinceSuccess === null
          ? 'успехов не было'
          : `${hoursLabel(entry.hoursSinceSuccess)} без успеха`;
      const failures = entry.failedSinceSuccess > 0 ? `; провалов подряд: ${entry.failedSinceSuccess}` : '';
      return `${entry.name} — ${age}${failures}`;
    })
    .join('; ');

  return {
    id: 'agent-downtime',
    severity,
    title: titles.join(', '),
    evidence,
    hint: 'Откройте «Агенты», проверьте провайдера и перезапустите агента; если падений нет — проверьте расписание.',
    tab: 'agents',
  };
}

/**
 * Инциденты для немедленной доставки.
 *
 * Только `red`: провайдер без баланса/ключа и агент, который не выдал
 * результат. `degraded` (серия 429 при живых успехах) доживает до утреннего
 * дайджеста — иначе транзиентный лимит будил бы оператора каждые несколько
 * часов, а через неделю такие алерты перестают читать.
 */
export function deriveIncidents(
  providers: readonly ProviderHealth[],
  downtime: readonly AgentDowntimeEntry[],
): WatchdogIncident[] {
  const incidents: WatchdogIncident[] = [];
  for (const provider of providers) {
    if (provider.state !== 'down') continue;
    incidents.push({
      key: `llm:${provider.provider}`,
      checkId: 'llm-providers',
      severity: 'red',
      title: `${provider.label}: ${providerStateLabel(provider)}`,
      hint: 'Пополните баланс или смените ключ провайдера.',
    });
  }

  for (const entry of downtime) {
    if (entry.state !== 'red') continue;
    incidents.push({
      key: `agent:${entry.slug}`,
      checkId: 'agent-downtime',
      severity: 'red',
      title:
        entry.hoursSinceSuccess === null
          ? `${entry.name}: успехов не было, провалов подряд ${entry.failedSinceSuccess}`
          : `${entry.name}: ${hoursLabel(entry.hoursSinceSuccess)} без результата`,
      hint: 'Откройте «Агенты» и перезапустите агента после проверки провайдера.',
    });
  }

  return incidents;
}

/** Отправлять ли инцидент: новый, ухудшившийся или прошло окно повтора. */
export function shouldSendIncident(
  incident: WatchdogIncident,
  previous: WatchdogIncidentMark | undefined,
  now: Date,
): boolean {
  if (!previous) return true;
  if (previous.severity === 'warn' && incident.severity === 'red') return true;
  const sentMs = Date.parse(previous.sentAt);
  if (!Number.isFinite(sentMs)) return true;
  return now.getTime() - sentMs >= WATCHDOG_INCIDENT_REPEAT_HOURS * 3_600_000;
}

/**
 * Кнопки быстрого перехода: только `url`.
 *
 * `callback_data` потребовал бы обработчика `callback_query` на админском
 * боте, которого в проекте нет (вебхук есть только у клиентского). `url`
 * работает сегодня и не создаёт нового канала ввода.
 */
export function buildWatchdogReplyMarkup(
  providers: readonly ProviderHealth[],
  adminUrl: string,
): Record<string, unknown> | undefined {
  const buttons = providers
    .filter(
      (provider) =>
        provider.billingUrl &&
        (provider.state === 'down' ||
          provider.state === 'degraded' ||
          // `unknown` с ошибкой в журнале — это «вызовов нет, но последний был
          // 402». Кнопка «пополнить» здесь нужна: именно этого действия не
          // хватает, чтобы провайдер снова стал `ok`.
          (provider.state === 'unknown' && provider.lastErrorAt !== null)),
    )
    .slice(0, 4)
    .map((provider) => ({
      text: `Пополнить ${provider.label}`.slice(0, 64),
      url: provider.billingUrl as string,
    }));

  const rows: Array<Array<{ text: string; url: string }>> = [];
  for (let index = 0; index < buttons.length; index += 2) {
    rows.push(buttons.slice(index, index + 2));
  }
  if (rows.length === 0) return undefined;
  // Telegram отклоняет всё сообщение, если кнопка ведёт на невалидный URL:
  // http(s) обязателен, локальный админ-URL в dev остаётся текстом.
  if (/^https?:\/\//i.test(adminUrl)) {
    rows.push([{ text: 'Открыть админку', url: adminUrl }]);
  }
  return { inline_keyboard: rows };
}

/** Сообщение об инциденте: одна проблема, действие и ссылка — без простыни. */
export function buildIncidentMessage(
  incident: WatchdogIncident,
  now: Date,
  adminUrl: string,
): string {
  const emoji = incident.severity === 'red' ? '🔴' : '⚠️';
  const tab = CHECK_TABS[incident.checkId];
  // Одна ссылка: сразу на вкладку, где проблему закрывают; общий `/admin/`
  // остаётся запасным вариантом, если вкладки нет.
  const link = tab ? tgLink(adminTabUrl(tab), ADMIN_TAB_LABELS[tab]) : tgLink(adminUrl, 'Открыть админку');
  return [
    `🐕 <b>Watchdog</b> · ${escapeHtml(watchdogTimeLabel(now))} (Тбилиси)`,
    '',
    `${emoji} <b>${escapeHtml(WATCHDOG_CHECK_LABELS[incident.checkId])}</b> — ${escapeHtml(clip(incident.title))}`,
    `→ ${escapeHtml(clip(incident.hint, 200))}`,
    `🔗 ${link}`,
  ].join('\n');
}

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
    lines.push('✅ Всё спокойно: задачи, очередь, ошибки, провайдеры и простой чистые.');
  } else {
    for (const item of items) {
      if (item.severity === 'ok') continue;
      lines.push(
        `${SEVERITY_EMOJI[item.severity]} <b>${escapeHtml(WATCHDOG_CHECK_LABELS[item.id])}</b> — ${escapeHtml(clip(item.title))}`,
      );
      if (item.evidence) lines.push(`<i>${escapeHtml(clip(item.evidence, 320))}</i>`);
      // Подсказка раньше жила только в админке: в Telegram оператор видел
      // проблему, но не действие. Одна строка на пункт — это и есть actionable.
      // Ссылка — гиперссылкой: голый URL даёт карточку предпросмотра и съедает
      // экран, а переход нужен сразу на вкладку, где проблему закрывают.
      const link = item.tab ? tgLink(adminTabUrl(item.tab), ADMIN_TAB_LABELS[item.tab]) : null;
      if (item.hint) {
        lines.push(`→ ${escapeHtml(clip(item.hint, 200))}${link ? ` · ${link}` : ''}`);
      } else if (link) {
        lines.push(`→ ${link}`);
      }
    }

    // Зелёные пункты называем одной строкой: админу важно знать, что проверено,
    // но не нужно пять строк «всё хорошо» под строками проблем.
    const passed = items.filter((item) => item.severity === 'ok').length;
    if (passed > 0) lines.push(`✅ Чисто: ${passed} из ${items.length}.`);
  }

  if (warnings.length > 0) {
    lines.push(`⚠️ Данные неполные: ${escapeHtml(clip(warnings[0], 220))}`);
  }

  lines.push(`🔗 ${tgLink(input.adminUrl, 'Открыть админку')}`);

  return lines.join('\n');
}

/** Пять проверок → статус. Чистая функция: тест не читает ни базы, ни сети. */
export function deriveWatchdogStatus(input: WatchdogInput): WatchdogStatus {
  const items: WatchdogItem[] = [
    tasksItem(input),
    queueItem(input),
    errorsItem(input),
    providersItem(input),
    downtimeItem(input),
  ];
  const status = worstOf(items.map((item) => item.severity));
  const warnings = input.warnings.slice(0, 3);
  const incidents = deriveIncidents(input.providers, input.agentsDowntime);

  return {
    dateKey: tbilisiDateKey(input.now),
    checkedAt: input.now.toISOString(),
    status,
    items,
    warnings,
    message: buildWatchdogMessage(input, status, items, warnings),
    adminUrl: input.adminUrl,
    providers: input.providers,
    downtime: input.agentsDowntime,
    incidents,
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
    const message = run.error || run.summary || (run.status === 'timeout' ? 'таймаут' : 'провал');
    errors.push({
      source: `задача «${run.taskName || run.taskId}»`,
      message,
      // У `task_runs` нет структурированных деталей: класс восстанавливаем из
      // текста, чтобы «задача «X» [402]» не превращалась в безымянный провал.
      ...failureKindOf(message),
      at: run.createdAt,
    });
  }
  for (const run of agentRuns) {
    if (run.status !== 'failed' && run.status !== 'timeout') continue;
    if (!inWindow(run.createdAt)) continue;
    const agentName = agents.find((agent) => agent.id === run.agentId)?.name || 'агент';
    const message = run.error || (run.status === 'timeout' ? 'таймаут' : 'провал');
    errors.push({
      source: `отчёт «${agentName}»`,
      message,
      ...failureKindOf(message),
      at: run.createdAt,
    });
  }
  for (const action of audit) {
    if (!(ERROR_ACTIONS as readonly string[]).includes(action.action)) continue;
    if (!inWindow(action.createdAt)) continue;
    const message =
      detailString(action.details, 'message') ||
      detailString(action.details, 'error') ||
      detailString(action.details, 'reason') ||
      action.action;
    const kind = detailString(action.details, 'kind');
    errors.push({
      source: detailString(action.details, 'provider') || action.action,
      // Провал исполнения действия уже назван своим кодом; текст берём из деталей.
      message,
      ...(kind ? { kind: kind as LlmFailureKind } : {}),
      ...(detailNumber(action.details, 'status') !== undefined
        ? { status: detailNumber(action.details, 'status') }
        : {}),
      at: action.createdAt,
    });
  }
  errors.sort((left, right) => right.at.localeCompare(left.at));

  // --- Провайдеры LLM и простой агентов ------------------------------------
  let providerHealth: ProviderHealth[] = [];
  try {
    const health = await loadProviderHealth(now);
    providerHealth = health.providers;
    warnings.push(...health.warnings);
  } catch (error) {
    warnings.push(warnText('Провайдеры LLM не проверены', error));
  }

  let downtime: AgentDowntimeEntry[] = [];
  try {
    const result = await loadAgentDowntime(now);
    downtime = result.entries;
    warnings.push(...result.warnings);
  } catch (error) {
    warnings.push(warnText('Простой агентов не проверен', error));
  }

  /**
   * Свежесть независимых проб контура.
   *
   * GitHub Actions — внешний cron, и он уже показал себя ненадёжным: пробы
   * молчали 15+ часов при расписании раз в 15 минут. Внутрипроцессный тикер это лечит,
   * но если тикер умрёт (или выключат env), увидеть это можно только здесь:
   * «пробы не обновлялись N ч» попадает в тот же дайджест, что и всё остальное.
   */
  try {
    const stale = serviceChecksStaleWarning(await hoursSinceLastServiceCheck(now));
    if (stale) warnings.push(stale);
  } catch (error) {
    warnings.push(warnText('Пробы контура не проверены', error));
  }

  return deriveWatchdogStatus({
    now,
    overdueTasks,
    stuckRuns,
    queue,
    hunter,
    errors: errors.slice(0, EVIDENCE_LIMIT),
    errorCount: errors.length,
    providers: providerHealth,
    agentsDowntime: downtime,
    warnings: Array.from(new Set(warnings)).slice(0, 3),
    adminUrl: pageUrl('/admin'),
  });
}

/* -------------------------------------------------------------------------- */
/* Идемпотентность отправки                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Через сколько часов молчания дайджеста бьём тревогу.
 *
 * Суточный cron может «тихо» не запуститься (лимит GitHub Actions, смена
 * расписания, упавший секрет), и тогда тишина в чате означает «алерт сломался»,
 * а не «всё хорошо». 26 ч — сутки плюс запас на дрейф расписания: в проде
 * дайджесты приходили в разное время (04:40Z…21:44Z), и окно в 24 ч давало бы
 * ложные срабатывания.
 */
export const WATCHDOG_DIGEST_GAP_HOURS = 26;

/**
 * Сколько часов прошло с последнего **успешно отправленного** дайджеста.
 *
 * `null` — отметок нет вовсе (свежая установка или журнал недоступен): в этом
 * случае молчим, иначе первый же запуск после выката объявил бы ложную тревогу.
 */
export async function hoursSinceLastDigest(now = new Date()): Promise<number | null> {
  try {
    // Окно больше, чем у проверки «сегодня»: инциденты пишут в журнал каждые
    // 15 минут и могли бы вытеснить отметку дайджеста из последних 200 записей.
    const actions = await listAdminActions(500);
    let latest = 0;
    for (const action of actions) {
      if (action.action !== WATCHDOG_ALERT_ACTION) continue;
      const at = Date.parse(action.createdAt);
      if (Number.isFinite(at) && at > latest) latest = at;
    }
    if (latest === 0) return null;
    return Math.max(0, (now.getTime() - latest) / 3_600_000);
  } catch (error) {
    console.warn(
      '[watchdog] digest gap check failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/** Сообщение о пропущенном дайджесте: одна причина, одно действие. */
export function buildDigestGapMessage(hours: number, now: Date, adminUrl: string): string {
  return [
    `🐕 <b>Watchdog</b> · ${escapeHtml(watchdogTimeLabel(now))} (Тбилиси)`,
    '',
    `⚠️ <b>Суточный дайджест не приходил ${hoursLabel(hours)}</b>`,
    `<i>Последняя отправка старше ${WATCHDOG_DIGEST_GAP_HOURS} ч: cron мог не запуститься, а тишина в чате не значит «всё хорошо».</i>`,
    '→ Проверьте GitHub Actions → watchdog и секрет CRON_SECRET.',
    `🔗 ${tgLink(adminUrl, 'Открыть админку')}`,
  ].join('\n');
}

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
export async function markWatchdogSent(status: WatchdogStatus): Promise<void> {  await logAdminAction({
    actor: 'watchdog',
    action: WATCHDOG_ALERT_ACTION,
    entityType: 'system',
    details: {
      dateKey: status.dateKey,
      status: status.status,
      items: status.items.map((item) => ({ id: item.id, severity: item.severity })),
      warnings: status.warnings,
      // Снимок состояния: по нему видно, что именно увидел оператор, даже если
      // провайдеры восстановились к моменту разбора.
      providers: status.providers.map((provider) => ({
        id: provider.provider,
        state: provider.state,
        kind: provider.lastKind,
      })),
      downtime: status.downtime
        .filter((entry) => entry.state !== 'ok')
        .map((entry) => ({ slug: entry.slug, state: entry.state })),
    },
  });
}

/**
 * Последние отметки об отправленных инцидентах.
 *
 * Читаем журнал, а не файл-маркер: диск Render эфемерный. Ключ — `key`
 * инцидента; хранится последняя отправка, чтобы повтор не чаще окна.
 *
 * Если по ключу есть более новое `watchdog_recovered`, инцидент считается
 * закрытым и в карту не попадает: иначе восстановление сообщалось бы на каждом
 * тике, пока запись не вытеснится из окна журнала.
 */
export async function listWatchdogIncidentMarks(
  limit = 500,
): Promise<Map<string, WatchdogIncidentMark>> {
  const marks = new Map<string, WatchdogIncidentMark>();
  const recoveredKeys = new Set<string>();
  try {
    const actions = await listAdminActions(limit);
    for (const action of actions) {
      const key = action.details?.key;
      if (typeof key !== 'string') continue;
      if (action.action === WATCHDOG_RECOVERY_ACTION) {
        recoveredKeys.add(key);
        continue;
      }
      if (action.action !== WATCHDOG_INCIDENT_ACTION) continue;
      const sentAt = action.details?.sentAt;
      const severity = action.details?.severity;
      if (typeof sentAt !== 'string') continue;
      if (recoveredKeys.has(key) || marks.has(key)) continue;
      marks.set(key, {
        key,
        severity: severity === 'red' ? 'red' : 'warn',
        sentAt,
      });
    }
  } catch (error) {
    console.warn(
      '[watchdog] incident marks read failed:',
      error instanceof Error ? error.message : error,
    );
  }
  return marks;
}

/** Действие журнала: инцидент закрыт восстановлением. */
export const WATCHDOG_RECOVERY_ACTION = 'watchdog_recovered';
/** Окно, в котором восстановление ещё имеет смысл сообщать. */
export const WATCHDOG_RECOVERY_WINDOW_HOURS = 24;

/** Что именно восстановилось: ключ инцидента и человеческая подпись. */
export interface WatchdogRecovery {
  key: string;
  label: string;
}

/**
 * Найти закрытые инциденты: провайдер/агент снова в норме.
 *
 * Читаем только «живые» отметки (без более нового `watchdog_recovered`),
 * поэтому уведомление уходит один раз. Старше суток — не сообщаем: за это
 * время оператор уже увидел дайджест, и «восстановилось» без контекста шумит.
 */
export function deriveRecoveries(
  marks: ReadonlyMap<string, WatchdogIncidentMark>,
  status: Pick<WatchdogStatus, 'providers' | 'downtime' | 'incidents'>,
  now: Date,
): WatchdogRecovery[] {
  const activeIncidents = new Set(status.incidents.map((incident) => incident.key));
  const windowMs = WATCHDOG_RECOVERY_WINDOW_HOURS * 3_600_000;
  const recoveries: WatchdogRecovery[] = [];

  for (const mark of Array.from(marks.values())) {
    if (activeIncidents.has(mark.key)) continue;
    const sentMs = Date.parse(mark.sentAt);
    if (!Number.isFinite(sentMs)) continue;
    const age = now.getTime() - sentMs;
    if (age < 0 || age > windowMs) continue;

    if (mark.key.startsWith('llm:')) {
      const providerId = mark.key.slice(4);
      const provider = status.providers.find((entry) => entry.provider === providerId);
      // Нет провайдера в снимке — ключ больше не настроен: молчим.
      if (!provider || provider.state !== 'ok') continue;
      recoveries.push({ key: mark.key, label: provider.label });
      continue;
    }

    if (mark.key.startsWith('agent:')) {
      const slug = mark.key.slice(6);
      const entry = status.downtime.find((item) => item.slug === slug);
      /**
       * Агент мог просто выпасть из снимка: `loadAgentDowntime` не показывает
       * тех, у кого давно нет прогонов. Это «мы перестали смотреть», а не
       * «агент снова отвечает» — иначе Watchdog рапортует о восстановлении
       * ровно в тот момент, когда перестал видеть проблему (в проде: три
       * ложных «Восстановлено» 08.12 при нулевых прогонах с 30.11).
       */
      if (!entry) continue;
      if (entry.state !== 'ok') continue;
      recoveries.push({ key: mark.key, label: entry.name });
    }
  }

  return recoveries;
}

/** Сообщение «снова в строю»: короткое, с временем и ссылкой. */
export function buildRecoveryMessage(
  recovery: WatchdogRecovery,
  now: Date,
  adminUrl: string,
): string {
  return [
    `🐕 <b>Watchdog</b> · ${escapeHtml(watchdogTimeLabel(now))} (Тбилиси)`,
    '',
    `✅ <b>Восстановлено</b> — ${escapeHtml(clip(recovery.label))}: снова отвечает.`,
    `🔗 ${tgLink(adminUrl, 'Открыть админку')}`,
  ].join('\n');
}

/** Пометить инцидент закрытым. Ошибка записи не отменяет сообщение. */
export async function markWatchdogRecovered(
  recovery: WatchdogRecovery,
  now = new Date(),
): Promise<void> {
  await logAdminAction({
    actor: 'watchdog',
    action: WATCHDOG_RECOVERY_ACTION,
    entityType: 'incident',
    entityId: recovery.key,
    details: { key: recovery.key, sentAt: now.toISOString() },
  });
}

/**
 * Пометить инцидент отправленным. Ошибка записи не отменяет сообщение.
 *
 * Отметка нужна и для дедупликации (не чаще окна повтора), и для восстановления:
 * по ней `deriveRecoveries` понимает, что инцидент был открыт и его пора закрыть.
 */
export async function markWatchdogIncident(
  incident: WatchdogIncident,
  dateKey: string,
  now = new Date(),
): Promise<void> {
  await logAdminAction({
    actor: 'watchdog',
    action: WATCHDOG_INCIDENT_ACTION,
    entityType: 'incident',
    entityId: incident.key,
    details: {
      key: incident.key,
      checkId: incident.checkId,
      severity: incident.severity,
      dateKey,
      sentAt: now.toISOString(),
    },
  });
}
