'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  Gauge,
  ListChecks,
  MessagesSquare,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';
import type { LucideIcon } from 'lucide-react';

import type { AdminMessages } from '@/lib/admin-i18n';
import type {
  AdminNotification,
  AdminNotificationsFeed,
  NotificationKind,
  NotificationSeverity,
  NotificationTab,
} from '@/lib/admin/notifications';
import type { WatchdogItem, WatchdogStatus } from '@/lib/admin/watchdog';
import type { CroAlert } from '@/lib/cro/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Уведомления»: курируемая лента событий админки.
 *
 * Верхняя строка — «Сейчас»: Watchdog и CRO, уже загруженные дашбордом. Это не
 * история, а текущее состояние, поэтому лента не пересчитывает их сама.
 *
 * Лента — плоские строки, а не карточки: событий десятки, и карточки превратили
 * бы просмотр в скроллинг. Дата-группы считаются по Тбилиси: тот же часовой
 * пояс, что у Watchdog и остальных сигналов админки.
 *
 * Тексты заголовков собираются здесь из словаря (`action` + `subject`), поэтому
 * сервер не знает про язык, а RU и EN выходят вместе.
 */

/* -------------------------------------------------------------------------- */
/* Константы                                                                  */
/* -------------------------------------------------------------------------- */

const TBILISI = 'Asia/Tbilisi';

/** Значение фильтра «без агента»: системные события и действия админа. */
const SYSTEM_AGENT = '__system__';

type TypeFilter = 'all' | 'errors' | NotificationKind;

/** Иконка по виду события: агент, задача, очередь, ошибка, деньги, система. */
const KIND_ICON: Record<NotificationKind, LucideIcon> = {
  report: Bot,
  task: ListChecks,
  queue: Send,
  hitl: MessagesSquare,
  error: AlertTriangle,
  money: CreditCard,
  admin: ShieldCheck,
  system: Activity,
};

/** Тон severity: заливка иконки, левая полоса непрочитанного, чип. */
const TONE: Record<
  NotificationSeverity,
  { tile: string; bar: string; chip: string }
> = {
  error: {
    tile: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
    bar: 'border-l-agentos-down',
    chip: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
  },
  warn: {
    tile: 'border-agentos-line bg-agentos-soft text-agentos-warn',
    bar: 'border-l-agentos-warn',
    chip: 'border-agentos-line bg-agentos-soft text-agentos-graphite',
  },
  success: {
    tile: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
    bar: 'border-l-agentos-up',
    chip: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  },
  info: {
    tile: 'border-agentos-line bg-agentos-bg text-agentos-muted',
    bar: 'border-l-transparent',
    chip: 'border-agentos-line bg-agentos-bg text-agentos-muted',
  },
};

/** Куда ведёт каждая проверка Watchdog: тот же маппинг, что у баннера. */
const WATCHDOG_TARGET: Record<WatchdogItem['id'], NotificationTab> = {
  'overdue-tasks': 'tasks',
  'stale-queue': 'actions',
  'critical-errors': 'agents',
  'llm-providers': 'analytics',
  'agent-downtime': 'agents',
};

const SEVERITY_RANK: Record<WatchdogItem['severity'], number> = { ok: 1, warn: 2, red: 3 };

/* -------------------------------------------------------------------------- */
/* Форматирование                                                             */
/* -------------------------------------------------------------------------- */

function tbilisiKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TBILISI,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function dayKey(iso: string): string {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? tbilisiKey(date) : iso.slice(0, 10);
}

/**
 * Заголовок дня: «Сегодня» / «Вчера» / «01 ноября».
 *
 * Формат фиксирован, а не относительный («5 минут назад»): относительное время
 * зависит от `Date.now()` на рендере и даёт расхождение гидратации. Полная дата
 * появляется только у старых групп.
 */
function dayLabel(iso: string, lang: Language, t: AdminMessages): string {
  const key = dayKey(iso);
  const now = new Date();
  if (key === tbilisiKey(now)) return t.notifications.groups.today;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === tbilisiKey(yesterday)) return t.notifications.groups.yesterday;

  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return key;
  return new Intl.DateTimeFormat(localeTag(lang), {
    timeZone: TBILISI,
    day: '2-digit',
    month: 'long',
  }).format(date);
}

function timeLabel(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso.slice(11, 16);
  return new Intl.DateTimeFormat(localeTag(lang), {
    timeZone: TBILISI,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/** Заголовок строки: словарь по `action`, `subject` подставляет сервер. */
function titleFor(item: AdminNotification, t: AdminMessages): string {
  const { titles, fallbacks } = t.notifications;

  switch (item.action) {
    case 'task.run':
      return titles.taskRun(item.subject ?? fallbacks.task);
    case 'task.run_failed':
      return titles.taskRunFailed(item.subject ?? fallbacks.task);
    case 'agent.run':
      return titles.agentReport(item.agentName ?? fallbacks.agent);
    case 'agent.run_failed':
      return titles.agentReportFailed(item.agentName ?? fallbacks.agent);
    case 'agent.feedback_negative':
      return titles.feedbackNegative(item.agentName ?? fallbacks.agent);
    case 'action.draft':
      return titles.draftCreated;
    case 'action.execute':
      return titles.actionExecuted;
    case 'action.execute_failed':
      return titles.actionFailed;
    case 'action.reject':
      return titles.actionRejected;
    case 'orchestrator.awaiting_approval':
      return titles.orchestratorAwaiting(item.subject ?? fallbacks.goal);
    case 'orchestrator.approved':
      return titles.orchestratorApproved(item.subject ?? fallbacks.goal);
    case 'orchestrator.rejected':
      return titles.orchestratorRejected(item.subject ?? fallbacks.goal);
    case 'hitl_escalation':
      return titles.hitlEscalation(item.subject ?? fallbacks.client);
    case 'hitl_reply':
      return titles.hitlReply;
    case 'hitl_closed':
      return titles.hitlClosed;
    case 'llm_error':
      return titles.llmError(item.subject ?? fallbacks.provider);
    case 'llm_fallback':
      return titles.llmFallback(item.subject ?? fallbacks.provider);
    case 'llm_provider_recovered':
      return titles.llmRecovered(item.subject ?? fallbacks.provider);
    case 'plan_activated':
      return titles.planActivated;
    case 'dashboard_tier_set':
      return titles.tierSet;
    case 'intelligence_level_set':
      return titles.intelligenceSet;
    case 'account_blocked':
      return titles.accountBlocked(item.subject ?? fallbacks.client);
    case 'account_unblocked':
      return titles.accountUnblocked(item.subject ?? fallbacks.client);
    case 'lead_updated':
      return titles.leadUpdated;
    case 'partner_paid':
      return titles.partnerPaid;
    case 'promptbook_run':
      return titles.promptbookRun;
    case 'promptbook_file_upload':
      return titles.promptbookFileUpload;
    case 'promptbook_file_delete':
      return titles.promptbookFileDelete;
    case 'payments_dunning':
      return titles.dunning;
    case 'watchdog_alert':
      return titles.watchdogAlert;
    default:
      return titles.unknown(item.action);
  }
}

/** Секция «Сейчас»: одна строка статуса с переходом к источнику. */
function StatusRow({
  icon: Icon,
  label,
  tone,
  headline,
  openLabel,
  onOpen,
}: {
  icon: LucideIcon;
  label: string;
  tone: 'red' | 'warn' | 'ok';
  headline: string;
  openLabel: string;
  onOpen: () => void;
}) {
  const tile =
    tone === 'red'
      ? 'border-agentos-downLine bg-agentos-downSoft text-agentos-down'
      : tone === 'warn'
        ? 'border-agentos-line bg-agentos-soft text-agentos-graphite'
        : 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText';

  return (
    <div className="flex items-start gap-2.5 rounded-agentos border border-agentos-line bg-agentos-card px-3 py-2.5">
      <span
        className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-control border', tile)}
        aria-hidden="true"
      >
        <Icon size={14} strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-agentos-subtle">
          {label}
        </p>
        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-[1.45] text-agentos-ink">
          {headline}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-control px-1.5 py-1 text-[10.5px] font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
      >
        {openLabel}
        <ArrowRight size={11} strokeWidth={1.9} aria-hidden="true" />
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Панель                                                                     */
/* -------------------------------------------------------------------------- */

export function NotificationsPanel({
  active,
  feed,
  loading,
  error,
  onRefresh,
  onNavigate,
  hasUnread,
  highlightedIds,
  onSeen,
  cro,
  croLoading,
  croError,
  watchdog,
  watchdogLoading,
  watchdogError,
}: {
  active: boolean;
  feed: AdminNotificationsFeed | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onNavigate: (tab: NotificationTab) => void;
  /** Есть ли непрочитанные: сдвиг watermark выполняет дашборд. */
  hasUnread: boolean;
  highlightedIds: ReadonlySet<string>;
  onSeen: () => void;
  cro: CroAlert | null;
  croLoading: boolean;
  croError: string;
  watchdog: WatchdogStatus | null;
  watchdogLoading: boolean;
  watchdogError: string;
}) {
  const { lang, t } = useAdminI18n();
  const copy = t.notifications;
  // Ссылка стабильна: иначе мемоизированные фильтры пересчитывались бы на
  // каждом рендере из-за нового `[]` при отсутствии ленты.
  const items = useMemo(() => feed?.notifications ?? [], [feed]);

  const [agentFilter, setAgentFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  // Открыли вкладку — фиксируем прочитанное. Таймер, чтобы не вызывать setState
  // родителя синхронно из эффекта (правило react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!active || !hasUnread) return;
    const timer = setTimeout(onSeen, 0);
    return () => clearTimeout(timer);
  }, [active, hasUnread, onSeen]);

  /** Агенты, которые реально есть в ленте: пустых опций не показываем. */
  const agentOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const item of items) {
      if (item.agentSlug && !seen.has(item.agentSlug)) {
        seen.set(item.agentSlug, item.agentName ?? item.agentSlug);
      }
    }
    return Array.from(seen.entries()).sort((left, right) => left[1].localeCompare(right[1]));
  }, [items]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const agentMatch =
          agentFilter === 'all'
            ? true
            : agentFilter === SYSTEM_AGENT
              ? item.agentSlug === null
              : item.agentSlug === agentFilter;
        if (!agentMatch) return false;

        if (typeFilter === 'all') return true;
        // «Ошибки» — фильтр по severity, а не по виду: оператор ищет все сбои.
        if (typeFilter === 'errors') return item.severity === 'error';
        return item.kind === typeFilter;
      }),
    [agentFilter, items, typeFilter],
  );

  const groups = useMemo(() => {
    const out: Array<{ key: string; label: string; rows: AdminNotification[] }> = [];
    for (const item of filtered) {
      const key = dayKey(item.at);
      const last = out[out.length - 1];
      if (last && last.key === key) {
        last.rows.push(item);
      } else {
        out.push({ key, label: dayLabel(item.at, lang, t), rows: [item] });
      }
    }
    return out;
  }, [filtered, lang, t]);

  const watchdogWorst = watchdog
    ? watchdog.items.reduce<WatchdogItem | null>((worst, item) => {
        if (item.severity === 'ok') return worst;
        if (!worst) return item;
        return SEVERITY_RANK[item.severity] > SEVERITY_RANK[worst.severity] ? item : worst;
      }, null)
    : null;

  /**
   * Провайдеры и простой — то, что раньше жило только в тексте алерта.
   * Показываем здесь, потому что строка «Сейчас» — единственное место,
   * где оператор видит текущее состояние, а не историю.
   */
  const configuredProviders = watchdog
    ? watchdog.providers.filter((provider) => provider.configured)
    : [];
  const unhealthyDowntime = watchdog
    ? watchdog.downtime.filter((entry) => entry.state !== 'ok')
    : [];

  const bothStatusEmpty = !cro && !watchdog;

  return (
    <section aria-labelledby="admin-heading-notifications">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-notifications"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-50"
        >
          {loading ? (
            <ThinkingOrb state="working" size={20} label="Загрузка" />
          ) : (
            <RefreshCw size={14} aria-hidden="true" />
          )}
          {copy.refresh}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-agentos border border-agentos-downLine bg-agentos-downSoft px-4 py-2.5 text-[12px] text-agentos-down"
        >
          <span className="inline-flex items-center gap-2">
            <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-control border border-agentos-downLine px-2 py-1 text-[11px] font-medium transition-colors hover:bg-agentos-down/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
          >
            {copy.retry}
          </button>
        </div>
      )}

      {/* «Сейчас» — текущее состояние, а не история. */}
      <div className="mt-4">
        <h3 className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
          {copy.now}
        </h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {watchdog && (
            <StatusRow
              icon={watchdog.status === 'ok' ? CheckCircle2 : watchdog.status === 'red' ? CircleAlert : Gauge}
              label={`Watchdog · ${t.overview.watchdog.status[watchdog.status]}`}
              tone={watchdog.status}
              headline={watchdogWorst ? watchdogWorst.title : t.overview.watchdog.allClear}
              openLabel={copy.open}
              onOpen={() => onNavigate(watchdogWorst ? WATCHDOG_TARGET[watchdogWorst.id] : 'overview')}
            />
          )}
          {cro && (
            <StatusRow
              icon={cro.status === 'green' ? CheckCircle2 : cro.status === 'red' ? CircleAlert : Gauge}
              label={`CRO · ${t.overview.cro.status[cro.status]}`}
              tone={cro.status === 'green' ? 'ok' : cro.status === 'yellow' ? 'warn' : 'red'}
              headline={cro.primaryAction}
              openLabel={copy.open}
              onOpen={() => onNavigate(cro.actionTab)}
            />
          )}
          {watchdogError && !watchdog && (
            <StatusRow
              icon={CircleAlert}
              label="Watchdog"
              tone="warn"
              headline={t.errors.map(watchdogError)}
              openLabel={copy.open}
              onOpen={() => onNavigate('overview')}
            />
          )}
          {croError && !cro && (
            <StatusRow
              icon={CircleAlert}
              label="CRO"
              tone="warn"
              headline={t.errors.map(croError)}
              openLabel={copy.open}
              onOpen={() => onNavigate('overview')}
            />
          )}
        </div>
        {watchdog && configuredProviders.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
              {t.overview.watchdog.providersTitle}
            </span>
            {configuredProviders.map((provider) => {
              const state = provider.state;
              const chip = (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-control border px-1.5 py-0.5 text-[10.5px]',
                    state === 'down'
                      ? 'border-agentos-downLine bg-agentos-downSoft text-agentos-down'
                      : state === 'degraded'
                        ? 'border-agentos-line bg-agentos-soft text-agentos-graphite'
                        : 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
                  )}
                >
                  {provider.label} · {t.overview.watchdog.providerStates[state]}
                  {state === 'down' && provider.hoursSinceOk !== null
                    ? ` · ${provider.hoursSinceOk} ч`
                    : ''}
                </span>
              );
              return provider.billingUrl && state === 'down' ? (
                <a
                  key={provider.provider}
                  href={provider.billingUrl}
                  target="_blank"
                  rel="noreferrer"
                  title={provider.billingUrl}
                  className="rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {chip}
                </a>
              ) : (
                <span key={provider.provider}>{chip}</span>
              );
            })}
          </div>
        )}
        {watchdog && unhealthyDowntime.length > 0 && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-agentos-muted">
            <span className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
              {t.overview.watchdog.downtime}
            </span>
            {unhealthyDowntime
              .slice(0, 3)
              .map((entry) =>
                entry.hoursSinceSuccess === null
                  ? entry.name
                  : `${entry.name} · ${entry.hoursSinceSuccess} ч`,
              )
              .join(' · ')}
          </p>
        )}
        {bothStatusEmpty && !watchdogError && !croError && (
          <p className="mt-2 inline-flex items-center gap-2 text-[11px] text-agentos-subtle">
            {croLoading || watchdogLoading ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" />
            ) : (
              <Bell size={12} aria-hidden="true" />
            )}
            {croLoading || watchdogLoading ? copy.nowLoading : copy.nowEmpty}
          </p>
        )}
        <p className="mt-1 text-[10.5px] leading-[1.5] text-agentos-faint">{copy.nowHint}</p>
      </div>

      <div className="mt-4 overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-agentos-line/70 px-3 py-2.5">
          <label className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
              {copy.filterAgent}
            </span>
            <select
              value={agentFilter}
              onChange={(event) => setAgentFilter(event.target.value)}
              className="h-8 max-w-[170px] rounded-control border border-agentos-line bg-agentos-bg px-1.5 text-[11.5px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <option value="all">{copy.allAgents}</option>
              {agentOptions.map(([slug, name]) => (
                <option key={slug} value={slug}>
                  {name}
                </option>
              ))}
              <option value={SYSTEM_AGENT}>{copy.systemAgent}</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
              {copy.filterType}
            </span>
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
              className="h-8 max-w-[170px] rounded-control border border-agentos-line bg-agentos-bg px-1.5 text-[11.5px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <option value="all">{copy.allTypes}</option>
              <option value="errors">{copy.types.errors}</option>
              {(['report', 'task', 'queue', 'hitl', 'money', 'admin', 'system'] as const).map(
                (kind) => (
                  <option key={kind} value={kind}>
                    {copy.types[kind]}
                  </option>
                ),
              )}
            </select>
          </label>

          <span className="ml-auto text-[10.5px] tabular-nums text-agentos-faint">
            {copy.shown(filtered.length, items.length)}
          </span>
        </div>

        {loading && !feed ? (
          <div className="divide-y divide-agentos-line/70" aria-hidden="true">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-4 py-3.5">
                <div className="h-[30px] w-[30px] shrink-0 animate-pulse rounded-control bg-agentos-soft" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-3 w-2/3 animate-pulse rounded bg-agentos-soft" />
                  <div className="h-2.5 w-1/2 animate-pulse rounded bg-agentos-soft" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-agentos-muted">{copy.empty}</p>
            <p className="mx-auto mt-1 max-w-[460px] text-[11.5px] leading-[1.55] text-agentos-subtle">
              {copy.emptyHint}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[13px] text-agentos-muted">{copy.filterEmpty}</p>
            <p className="mx-auto mt-1 max-w-[460px] text-[11.5px] leading-[1.55] text-agentos-subtle">
              {copy.filterEmptyHint}
            </p>
          </div>
        ) : (
          <div>
            {groups.map((group) => (
              <div key={group.key}>
                <h3 className="border-b border-agentos-line/70 bg-agentos-bg/60 px-4 py-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                  {group.label}
                </h3>
                <ol>
                  {group.rows.map((item) => {
                    const Icon = KIND_ICON[item.kind];
                    const tone = TONE[item.severity];
                    const isNew = highlightedIds.has(item.id);

                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (item.target) onNavigate(item.target);
                          }}
                          disabled={!item.target}
                          className={cn(
                            'group flex w-full items-start gap-3 border-b border-l-2 border-agentos-line/70 px-4 py-3 text-left transition-colors last:border-b-0',
                            tone.bar,
                            isNew ? 'bg-agentos-soft/60' : 'bg-transparent',
                            item.target
                              ? 'hover:bg-agentos-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-agentos-ink/30'
                              : 'cursor-default',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-control border',
                              tone.tile,
                            )}
                            aria-hidden="true"
                          >
                            <Icon size={14} strokeWidth={1.8} />
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="flex items-start justify-between gap-3">
                              <span className="text-[12.5px] font-medium leading-[1.4] text-agentos-ink">
                                {titleFor(item, t)}
                              </span>
                              <time
                                dateTime={item.at}
                                className="shrink-0 text-[10.5px] tabular-nums text-agentos-subtle"
                              >
                                {timeLabel(item.at, lang)}
                              </time>
                            </span>

                            {item.detail && (
                              <span className="mt-1 block line-clamp-2 max-w-[72ch] text-[11px] leading-[1.5] text-agentos-muted">
                                {item.detail}
                              </span>
                            )}

                            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {item.agentName && (
                                <span className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] text-agentos-muted">
                                  {item.agentName}
                                </span>
                              )}
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px]',
                                  tone.chip,
                                )}
                              >
                                {copy.severities[item.severity]}
                              </span>
                            </span>
                          </span>

                          {item.target && (
                            <ArrowRight
                              size={12}
                              strokeWidth={1.9}
                              aria-hidden="true"
                              className="mt-1 shrink-0 text-agentos-faint transition-colors group-hover:text-agentos-ink"
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-agentos-line/70 px-4 py-2.5 text-[10.5px] text-agentos-faint">
          <span>{copy.shown(filtered.length, items.length)}</span>
          {feed?.missingSystemEvents && (
            <span className="min-w-0 truncate" title={copy.sources.fileMode}>
              {copy.sources.fileMode}
            </span>
          )}
          {feed && feed.unavailable.length > 0 && (
            <span
              className="min-w-0 truncate"
              title={copy.sources.unavailable(feed.unavailable.join(', '))}
            >
              {copy.sources.unavailable(feed.unavailable.join(', '))}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
