'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Info,
  LayoutGrid,
  Network,
  Play,
  ScrollText,
  Users,
  XCircle,
} from 'lucide-react';

import { fetchAdminAgents, runAdminAgent, runAdminCrawler } from '@/lib/admin/client';
import type { AdminMessages } from '@/lib/admin-i18n';
import { AEO_AUDITOR_SLUG } from '@/lib/admin/aeo/types';
import { agentIntelligenceLevel } from '@/lib/agents/intelligence';
import {
  AX_DESIGNER_SLUG,
  CRAWLER_SLUG,
  isStubAgent,
  LEAD_DEVELOPER_SLUG,
  PROMPT_ARCHITECT_SLUG,
  REVENUE_SCOUT_SLUG,
  STUB_AGENT_SLUGS,
  type AgentBrief,
  type AgentCategory,
  type AgentPriority,
  type AgentRun,
  type AgentSummary,
  type CrawlerBrief,
  type TaskRun,
} from '@/lib/agents/types';
import { localeTag, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';
import AgentsNetwork from './agents-network';
import AeoAgentCard from './agents/aeo-agent-card';
import AgentPassportModal from './agents/agent-passport-modal';
import AgentResultModal from './agents/agent-result-modal';
import AgentRunProgressModal, { type RunProgressPhase } from './agents/agent-run-progress-modal';
import AuditLog from './agents/audit-log';
import AxDesignerBriefModal from './agents/ax-designer-brief-modal';
import CrawlerBriefModal from './agents/crawler-brief-modal';
import LeadManager from './outreach/lead-manager';
import LeadDeveloperBriefModal from './agents/lead-developer-brief-modal';
import PromptArchitectBriefModal from './agents/prompt-architect-brief-modal';
import RevenueScoutBriefModal from './agents/revenue-scout-brief-modal';
import OrchestratorPanel from './agents/orchestrator-panel';
import { AgentGlyph } from './agents/agent-icon';
import { PRIORITY_DOT } from './agents/priority-dot';
import { useAdminI18n } from './i18n';
import { ThinkingOrb } from './ThinkingOrb';

function formatDate(value: string | null, lang: Language, t: AdminMessages): string {
  if (!value) return t.agents.neverRun;
  try {
    return new Date(value).toLocaleString(localeTag(lang), {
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

const PRIORITY_FILTERS: Array<'all' | AgentPriority> = ['all', 'critical', 'routine', 'on-demand'];

/** Аутрич-агент: у него одного есть второй вход «следующий шаг». */
const FOLLOW_UP_SLUG = 'outreach-hunter';

/**
 * Фильтр по категории (миграция 041).
 *
 * Внутренние агенты работают на студию, клиентские — на бизнес клиента и видны
 * в его кабинете. Админке нужны обе категории: это её полная армия.
 */
const CATEGORY_FILTERS: Array<'all' | AgentCategory> = ['all', 'internal', 'client'];

/** Две визуализации совета: сетка карточек и граф связей «Agent Network». */
type AgentViewMode = 'grid' | 'network';

const VIEW_MODES: Array<{ id: AgentViewMode; icon: typeof LayoutGrid }> = [
  { id: 'grid', icon: LayoutGrid },
  { id: 'network', icon: Network },
];

/**
 * Три подвкладки раздела «Агенты»: карточки, журнал аудита и лид-менеджер.
 * Лид-менеджер живёт здесь, а не отдельной вкладкой верхнего уровня: он
 * относится к тому же Hunter-пайплайну, а порядок верхних вкладок закреплён
 * тестом (`tests/pipeline.test.mts`).
 */
type AgentsView = 'agents' | 'audit' | 'leads';

/**
 * Роль, которой для запуска нужен бриф, и сам агент.
 *
 * `kind` — слаг, а не флаг «есть бриф»: формы у ролей несовместимы (отрасль и
 * город, запрос фичи и ограничения, сырая идея и рамки), и рендер выбирает
 * модалку по нему. Без признака роли один `AgentSummary` открывал бы форму чужой
 * роли. Значения берутся из констант `lib/agents/types`, чтобы сравнение в
 * `startRun` и рендер не разошлись со списком слагов.
 */
type BriefRequest =
  | { kind: typeof REVENUE_SCOUT_SLUG; agent: AgentSummary }
  | { kind: typeof LEAD_DEVELOPER_SLUG; agent: AgentSummary }
  | { kind: typeof PROMPT_ARCHITECT_SLUG; agent: AgentSummary }
  | { kind: typeof AX_DESIGNER_SLUG; agent: AgentSummary }
  | { kind: typeof CRAWLER_SLUG; agent: AgentSummary };

export default function AgentsPanel({
  active,
  onOpenActions,
}: {
  active: boolean;
  /** Переключить админку на «Очередь действий» после аутрич-пакета. */
  onOpenActions?: () => void;
}) {
  const { lang, t } = useAdminI18n();
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  /** Итог последнего аутрич-пакета: сколько черновиков легло в очередь. */
  const [outreachNotice, setOutreachNotice] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);
  /** Какой агент сейчас генерирует отчёт: карточка показывает спиннер. */
  const [runningId, setRunningId] = useState<string | null>(null);
  /** Открытый результат: null — модалка закрыта. */
  const [result, setResult] = useState<{ agentName: string; run: AgentRun } | null>(null);
  /** Открытый прогресс запуска: null — окно закрыто. Стадии двигает таймер. */
  const [runProgress, setRunProgress] = useState<{
    agentName: string;
    phase: RunProgressPhase;
  } | null>(null);
  /** Открытый «паспорт агента»: null — модалка закрыта. */
  const [passportAgent, setPassportAgent] = useState<AgentSummary | null>(null);
  /** Открытый бриф роли, которой нужен вход: null — модалки нет. */
  const [brief, setBrief] = useState<BriefRequest | null>(null);
  /** Фильтр по важности: 'all' — показываем весь совет. */
  const [priorityFilter, setPriorityFilter] = useState<'all' | AgentPriority>('all');
  /** Фильтр по категории: внутренние агенты студии или клиентские (миграция 041). */
  const [categoryFilter, setCategoryFilter] = useState<'all' | AgentCategory>('all');
  /** Визуализация совета: сетка карточек (по умолчанию) или граф связей. */
  const [viewMode, setViewMode] = useState<AgentViewMode>('grid');
  /** Подвкладка: карточки агентов или журнал аудита. */
  const [view, setView] = useState<AgentsView>('agents');

  /**
   * Таймер передачи эстафеты «прогресс → отчёт» и флаг «окно скрыли руками».
   * Таймер живёт вне React: чистим его при размонтировании панели.
   */
  const reportTimer = useRef<number | null>(null);
  const progressDismissed = useRef(false);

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

  // Таймер прогресса живёт вне React: без очистки он дёрнул бы setState после
  // размонтирования (React это логирует, а результат всё равно потерян).
  useEffect(() => {
    return () => {
      if (reportTimer.current !== null) window.clearTimeout(reportTimer.current);
    };
  }, []);

  /**
   * Запуск агента: LLM синхронно генерирует отчёт, сервер пишет `agent_runs`.
   * Пока запрос в полёте, блокируем все кнопки — два одновременных платных
   * вызова не нужны. После успеха обновляем счётчик ценности локально, не
   * перезагружая всю панель, и открываем модалку с полным текстом.
   *
   * Сразу по клику открывается окно прогресса: роут отвечает одним JSON в
   * конце, и без него админ видел бы только спиннер на карточке. Стадии идут
   * по таймеру, но «Done» и 100% ставит только ответ API — фальшивого финала
   * здесь нет. Ошибка закрывает окно и показывает прежний баннер.
   *
   * Для `outreach-hunter` сервер дополнительно возвращает счётчики пакета:
   * показываем их строкой-сводкой и кнопкой перехода в очередь.
   *
   * `brief` — вход роли, которой он нужен (разведка рынка, техническое задание).
   * Тип — объединение брифов: сервер валидирует форму схемой конкретного слага,
   * поэтому модалка своей роли и объект брифа всегда едут вместе.
   */
  async function handleRun(
    agent: AgentSummary,
    brief?: AgentBrief,
    options: { followUp?: boolean } = {},
  ) {
    if (runningId) return;
    setRunningId(agent.id);
    setError('');
    setOutreachNotice(null);
    progressDismissed.current = false;
    setRunProgress({ agentName: agent.name, phase: 'running' });

    const response = options.followUp
      ? await runAdminAgent(agent.id, brief, { followUp: true })
      : await runAdminAgent(agent.id, brief);

    if (!response.ok) {
      // Ошибка — не повод рисовать «готово»: закрываем прогресс, причину
      // покажет прежний баннер над сеткой.
      setRunningId(null);
      setRunProgress(null);
      setError(response.error);
      return;
    }

    const run = response.run;
    markAgentRun(agent.id, run);
    if (response.outreach) {
      setOutreachNotice({
        text: response.outreach.followUp
          ? t.agents.outreach.followUpNotice(
              response.outreach.created,
              response.outreach.awaiting,
              response.outreach.notDue,
              response.outreach.completed,
            )
          : t.agents.outreach.notice(
              response.outreach.created,
              response.outreach.skipped,
              response.outreach.failed,
            ),
        tone:
          response.outreach.failed > 0 || response.outreach.partial || run.status === 'failed'
            ? 'warn'
            : 'ok',
      });
    }

    presentRunResult(agent.name, run);
  }

  /** Локально обновить счётчик ценности и время запуска, не перезагружая панель. */
  function markAgentRun(agentId: string, run: AgentRun) {
    setAgents((rows) =>
      rows.map((row) =>
        row.id === agentId
          ? {
              ...row,
              valueCount: row.valueCount + (run.valueGenerated ? 1 : 0),
              lastRunAt: run.createdAt,
            }
          : row,
      ),
    );
  }

  /**
   * «Done» и модалка отчёта — общий финал для LLM-ролей и краулера.
   *
   * «Done» ставит только реальный ответ: окно прогресса двигает таймер, и без
   * этой границы полоса дошла бы до 100% на ошибке. Окно, скрытое руками, не
   * открываем снова — сразу отчёт. Финальному этапу даём 700 мс и передаём
   * эстафету модалке: две Radix-модалки разом дрались бы за фокус и скролл.
   */
  function presentRunResult(agentName: string, run: AgentRun) {
    if (progressDismissed.current) {
      setRunningId(null);
      setRunProgress(null);
      setResult({ agentName, run });
      return;
    }

    setRunProgress({ agentName, phase: 'done' });
    if (reportTimer.current !== null) window.clearTimeout(reportTimer.current);
    reportTimer.current = window.setTimeout(() => {
      reportTimer.current = null;
      setRunningId(null);
      setRunProgress(null);
      setResult({ agentName, run });
    }, 700);
  }

  /**
   * Запуск краулера: тот же таймлайн и та же модалка отчёта, но другой роут.
   *
   * Почему не `handleRun`: краулер не зовёт модель и не возвращает `outreach`,
   * зато возвращает счётчики прогона. Отчёт приходит в `run.outputText` — его
   * рисует штатная модалка, поэтому отдельных «логов» в реальном времени не
   * нужно (SSE в проекте нет, см. `run-progress-timeline.ts`).
   */
  async function handleCrawlerRun(agent: AgentSummary, brief: CrawlerBrief) {
    if (runningId) return;
    setRunningId(agent.id);
    setError('');
    setOutreachNotice(null);
    progressDismissed.current = false;
    setRunProgress({ agentName: agent.name, phase: 'running' });

    const response = await runAdminCrawler(brief);

    if (!response.ok) {
      setRunningId(null);
      setRunProgress(null);
      setError(response.error);
      return;
    }

    markAgentRun(agent.id, response.run);
    presentRunResult(agent.name, response.run);
  }

  /**
   * Единая точка входа запуска: карточка, паспорт и граф зовут её, а не
   * `handleRun` напрямую. Иначе у ролей с брифом запуск из графа или паспорта
   * ушёл бы без входа и модель получила бы пустую формулировку.
   *
   * Ролей с брифом четыре, и формы разные — поэтому в состояние кладётся слаг
   * роли (`kind`), а не один `agent`: иначе модалка разведчика открылась бы для
   * «Ведущего разработчика» и попросила отрасль с городом.
   *
   * Остальные роли запускаются одним кликом, как раньше: лишняя модалка ради
   * единообразия только замедляла бы ежедневные запуски.
   */
  function startRun(agent: AgentSummary) {
    if (runningId) return;
    // Заглушка Phase 1: карточка, паспорт и граф уже блокируют кнопку, но вход
    // один — страховка на случай нового пути запуска. Молча ничего не делаем:
    // сервер ответил бы 409, а красный баннер на карточке «в разработке» — шум.
    if (isStubAgent(agent.slug)) return;
    if (agent.slug === REVENUE_SCOUT_SLUG) {
      setBrief({ kind: REVENUE_SCOUT_SLUG, agent });
      return;
    }
    if (agent.slug === LEAD_DEVELOPER_SLUG) {
      setBrief({ kind: LEAD_DEVELOPER_SLUG, agent });
      return;
    }
    if (agent.slug === PROMPT_ARCHITECT_SLUG) {
      setBrief({ kind: PROMPT_ARCHITECT_SLUG, agent });
      return;
    }
    if (agent.slug === AX_DESIGNER_SLUG) {
      setBrief({ kind: AX_DESIGNER_SLUG, agent });
      return;
    }
    if (agent.slug === CRAWLER_SLUG) {
      setBrief({ kind: CRAWLER_SLUG, agent });
      return;
    }
    void handleRun(agent);
  }

  const visibleAgents = agents.filter(
    (agent) =>
      (priorityFilter === 'all' || agent.priority === priorityFilter) &&
      (categoryFilter === 'all' || agent.category === categoryFilter),
  );

  /**
   * Центр графа — оркестратор, даже если фильтр приоритета его скрыл: без
   * планировщика у кольца нет смысла. Остальные узлы — worker-агенты, которые
   * прошли фильтр. `meta-agent` — страховка для старых строк без `agentType`.
   */
  const orchestrator =
    agents.find((agent) => agent.agentType === 'orchestrator') ??
    agents.find((agent) => agent.slug === 'meta-agent') ??
    null;
  const networkWorkers = visibleAgents.filter(
    (agent) => agent.id !== orchestrator?.id && agent.agentType !== 'orchestrator',
  );

  const subTabs = [
    { id: 'agents' as const, icon: Bot, label: t.agents.subTabs.agents },
    { id: 'audit' as const, icon: ScrollText, label: t.agents.subTabs.audit },
    { id: 'leads' as const, icon: Users, label: t.agents.subTabs.leads },
  ];

  /** Hunter нужен лид-менеджеру для точечного запуска по отмеченным строкам. */
  const hunterAgent = agents.find((agent) => agent.slug === FOLLOW_UP_SLUG) ?? null;

  /**
   * Стрелки переключают подвкладки — требование ARIA для role="tablist".
   * Фокус ведём по id: roving tabIndex делает неактивную кнопку недоступной
   * для Tab, но стрелки должны работать из любой позиции. Обход по массиву, а
   * не по паре `agents/audit`: третья вкладка иначе выпала бы из клавиатуры.
   */
  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = subTabs.findIndex((tab) => tab.id === view);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = subTabs[(current + delta + subTabs.length) % subTabs.length].id;
    setView(next);
    document.getElementById(`admin-agents-tab-${next}`)?.focus();
  }

  return (
    <section
      aria-labelledby={
        view === 'agents'
          ? 'admin-heading-agents'
          : view === 'audit'
            ? 'admin-heading-audit'
            : 'admin-heading-leads'
      }
    >
      <div
        role="tablist"
        aria-label={t.agents.heading}
        className="mb-4 inline-flex flex-wrap items-center gap-1 rounded-full border border-agentos-line bg-agentos-card p-1"
        onKeyDown={handleTabKeyDown}
      >
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = view === tab.id;

          return (
            <button
              key={tab.id}
              id={`admin-agents-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`admin-agents-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setView(tab.id)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 ${
                isActive
                  ? 'bg-agentos-ink text-agentos-inverseInk'
                  : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink'
              }`}
            >
              <Icon size={13} strokeWidth={1.8} aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {view === 'agents' ? (
        <div
          id="admin-agents-panel-agents"
          role="tabpanel"
          aria-labelledby="admin-agents-tab-agents"
        >
          <OrchestratorPanel onCompleted={() => void load()} />

          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="admin-heading-agents" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {t.agents.heading}
              </h2>
              <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
                {t.agents.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={runningId !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink disabled:opacity-50"
            >
              <Bot size={14} aria-hidden="true" />
              {t.common.refresh}
            </button>
          </div>

          {error && (
            <p role="alert" className="mb-4 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] text-agentos-down">
              {t.errors.map(error)}
            </p>
          )}

          {outreachNotice && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'mb-4 flex flex-wrap items-center justify-between gap-2 rounded-control border px-3 py-2 text-[12.5px] leading-[1.55]',
                outreachNotice.tone === 'warn'
                  ? 'border-agentos-warn/40 bg-agentos-warn/5 text-agentos-warn'
                  : 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText',
              )}
            >
              <span>{outreachNotice.text}</span>
              {onOpenActions ? (
                <button
                  type="button"
                  onClick={onOpenActions}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {t.agents.outreach.openQueue}
                </button>
              ) : null}
            </div>
          )}

          {loading ? (
            <p
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 py-8 text-[13px] text-agentos-muted"
            >
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative /> {t.agents.loading}
            </p>
          ) : agents.length === 0 ? (
            <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-5 py-10 text-center">
              <p className="text-[13px] text-agentos-muted">
                {t.agents.empty}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label={t.agents.filterLabel}
                >
                  {PRIORITY_FILTERS.map((value) => {
                    const isActive = priorityFilter === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setPriorityFilter(value)}
                        aria-pressed={isActive}
                        className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[11.5px] transition-colors ${
                          isActive
                            ? 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk'
                            : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink'
                        }`}
                      >
                        {value === 'all' ? t.agents.filterAll : t.agents.priorityNames[value]}
                      </button>
                    );
                  })}
                </div>

                {/* Вторая ось фильтра: чьи это агенты — студии или клиента. */}
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label={t.agents.categoryLabel}
                >
                  {CATEGORY_FILTERS.map((value) => {
                    const isActive = categoryFilter === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setCategoryFilter(value)}
                        aria-pressed={isActive}
                        className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[11.5px] transition-colors ${
                          isActive
                            ? 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk'
                            : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink'
                        }`}
                      >
                        {value === 'all' ? t.agents.filterAll : t.agents.categoryNames[value]}
                      </button>
                    );
                  })}
                </div>

                {/* Переключатель визуализации: сетка карточек или граф связей. */}
                <div
                  role="group"
                  aria-label={t.agents.viewModes.label}
                  className="ml-auto inline-flex items-center gap-0.5 rounded-full border border-agentos-line bg-agentos-card p-0.5"
                >
                  {VIEW_MODES.map((mode) => {
                    const Icon = mode.icon;
                    const isActive = viewMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setViewMode(mode.id)}
                        aria-pressed={isActive}
                        className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 ${
                          isActive
                            ? 'bg-agentos-ink text-agentos-inverseInk'
                            : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink'
                        }`}
                      >
                        <Icon size={12} strokeWidth={1.8} aria-hidden="true" />
                        {t.agents.viewModes[mode.id]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {visibleAgents.length === 0 ? (
                <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-5 py-10 text-center">
                  <p className="text-[13px] text-agentos-muted">{t.agents.filterEmpty}</p>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {visibleAgents.map((agent) => {
                    // AEO-Агент рисует свою карточку: у него другой контракт
                    // запуска (сайт, конкуренты) и своя страница отчёта.
                    // Второй карточки в сетке нет — этой веткой заменяется
                    // общая разметка для одного слага.
                    if (agent.slug === AEO_AUDITOR_SLUG) {
                      return <AeoAgentCard key={agent.id} agentId={agent.id} />;
                    }

                    const isRunning = runningId === agent.id;
                    const isStub = isStubAgent(agent.slug);
                    return (
                      <article key={agent.id} className="flex flex-col rounded-[8px] border border-agentos-line bg-agentos-card p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                role="img"
                                aria-label={t.agents.priorityNames[agent.priority]}
                                title={t.agents.priorityNames[agent.priority]}
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_DOT[agent.priority]}`}
                              />
                              <AgentGlyph
                                slug={agent.slug}
                                size={16}
                                className="shrink-0 text-agentos-muted"
                              />
                              <h3 className="min-w-0 truncate text-[14px] font-semibold text-agentos-ink">{agent.name}</h3>
                            </div>
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-agentos-subtle">
                              {agent.slug}
                              <span className="rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 font-sans text-[10px] uppercase tracking-[0.06em]">
                                {t.agents.categoryNames[agent.category]}
                              </span>
                              {/* Потолок роли, а не уровень аккаунта: карточка
                                  глобальная, поэтому честно показывает, что
                                  эта роль умеет максимум. */}
                              <IntelligenceBadge level={agentIntelligenceLevel(agent.slug)} size="xs" />
                              {/* Заглушка: запуска ещё нет, поэтому чип честно
                                  говорит об этом рядом со слагом. */}
                              {isStub && (
                                <span className="rounded-full border border-agentos-warn/40 bg-agentos-warn/5 px-1.5 py-0.5 font-sans text-[10px] uppercase tracking-[0.06em] text-agentos-warn">
                                  {t.agents.stubBadge}
                                </span>
                              )}
                            </p>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                              agent.status === 'running' || isRunning
                                ? 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink'
                                : 'border-agentos-line bg-agentos-bg text-agentos-muted'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${agent.status === 'running' || isRunning ? 'bg-agentos-up animate-pulse' : 'bg-agentos-faint'}`}
                              aria-hidden="true"
                            />
                            {agent.status === 'running' || isRunning ? t.agents.running : t.agents.idle}
                          </span>
                        </div>

                        <p className="mt-2 line-clamp-2 text-[12px] leading-[1.55] text-agentos-muted">{agent.description}</p>
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-agentos-subtle">
                          <Clock size={11} className="shrink-0 text-agentos-faint" aria-hidden="true" />
                          <span className="sr-only">{t.agents.frequencyLabel} </span>
                          {agent.frequency}
                        </p>

                        <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-agentos-line py-2.5">
                          <div>
                            <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">{t.agents.value}</dt>
                            <dd className="mt-0.5 text-[13px] font-medium tabular-nums text-agentos-ink">
                              {t.agents.reports(agent.valueCount)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">{t.agents.lastRunLabel}</dt>
                            <dd className="mt-0.5 text-[12px] text-agentos-ink">{formatDate(agent.lastRunAt, lang, t)}</dd>
                          </div>
                        </dl>

                        {agent.recentRuns.length > 0 && (
                          <ul className="mt-2 space-y-1.5">
                            {agent.recentRuns.map((run) => (
                              <li key={run.id} className="flex items-start gap-1.5 text-[11.5px] text-agentos-muted">
                                <span className="mt-0.5 shrink-0">{runIcon(run.status)}</span>
                                <span className="min-w-0">
                                  <span className="block truncate text-agentos-ink">{run.taskName || t.agents.taskFallback}</span>
                                  <span className="block truncate">{run.summary || t.tasks.runStatuses[run.status]}</span>
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {agent.recentRuns.length === 0 && (
                          <p className="mt-2 text-[11.5px] text-agentos-muted">{t.agents.noRuns}</p>
                        )}

                        <div className="mt-auto flex items-center gap-2 pt-3">
                          <button
                            type="button"
                            onClick={() => startRun(agent)}
                            disabled={runningId !== null || isStub}
                            aria-busy={isRunning}
                            title={isStub ? t.agents.stubRunHint : undefined}
                            className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isRunning ? (
                              <ThinkingOrb
                                state="working"
                                size={20}
                                label={t.agents.running}
                                decorative
                              />
                            ) : (
                              <Play size={13} strokeWidth={2.2} aria-hidden="true" />
                            )}
                            {isRunning ? t.agents.runStarting : t.agents.runButton}
                          </button>
                          {agent.slug === FOLLOW_UP_SLUG && (
                            <button
                              type="button"
                              onClick={() => void handleRun(agent, undefined, { followUp: true })}
                              disabled={runningId !== null}
                              title={t.agents.outreach.followUpHint}
                              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {t.agents.outreach.followUpButton}
                            </button>
                          )}
                          {/* Паспорт: полное описание роли, частота и приоритет без ухода со страницы. */}
                          <button
                            type="button"
                            onClick={() => setPassportAgent(agent)}
                            aria-label={t.agents.passport.open}
                            aria-haspopup="dialog"
                            title={t.agents.passport.open}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                          >
                            <Info size={15} strokeWidth={1.8} aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <AgentsNetwork
                  agents={networkWorkers}
                  orchestrator={orchestrator}
                  runningId={runningId}
                  onRun={(agent) => startRun(agent)}
                  disabledSlugs={STUB_AGENT_SLUGS}
                />
              )}
            </>
          )}

          {/* Прогресс запуска: открывается по клику и закрывается сам, когда
              ответ пришёл и отчёт передан модалке ниже. */}
          {runProgress ? (
            <AgentRunProgressModal
              open
              agentName={runProgress.agentName}
              phase={runProgress.phase}
              onClose={() => {
                progressDismissed.current = true;
                setRunProgress(null);
              }}
            />
          ) : null}

          <AgentResultModal
            run={result?.run ?? null}
            agentName={result?.agentName ?? ''}
            onClose={() => setResult(null)}
          />

          {/* Запуск из паспорта закрывает его первым: иначе модалка результата
              открылась бы поверх уже открытой модалки.

              `key` по агенту — сброс вкладки и истории при каждом открытии:
              компонент смонтирован постоянно (`agent === null` рисует null), и
              без ключа паспорт открывался бы на вкладке, где его закрыли, с
              историей предыдущего агента. */}
          <AgentPassportModal
            key={passportAgent?.id ?? 'closed'}
            agent={passportAgent}
            runningId={runningId}
            onClose={() => setPassportAgent(null)}
            onRun={(agent) => {
              setPassportAgent(null);
              startRun(agent);
            }}
            onOpenRun={(agent, run) => {
              // Паспорт закрывается первым: две Radix-модалки одновременно
              // борются за фокус и блокировку скролла.
              setPassportAgent(null);
              setResult({ agentName: agent.name, run });
            }}
          />

          {/* Брифы: у каждой роли с обязательным входом своя модалка, а
              `brief.kind` решает, какая откроется. Родитель размонтирует
              модалку после отправки, поэтому поля не переживают закрытие и не
              подставляют прошлый город или запрос в следующий запуск. */}
          {brief?.kind === REVENUE_SCOUT_SLUG ? (
            <RevenueScoutBriefModal
              agent={brief.agent}
              runningId={runningId}
              onClose={() => setBrief(null)}
              onSubmit={(agent, scoutBrief) => {
                setBrief(null);
                void handleRun(agent, scoutBrief);
              }}
            />
          ) : null}

          {brief?.kind === LEAD_DEVELOPER_SLUG ? (
            <LeadDeveloperBriefModal
              agent={brief.agent}
              runningId={runningId}
              onClose={() => setBrief(null)}
              onSubmit={(agent, developerBrief) => {
                setBrief(null);
                void handleRun(agent, developerBrief);
              }}
            />
          ) : null}

          {brief?.kind === PROMPT_ARCHITECT_SLUG ? (
            <PromptArchitectBriefModal
              agent={brief.agent}
              runningId={runningId}
              onClose={() => setBrief(null)}
              onSubmit={(agent, architectBrief) => {
                setBrief(null);
                void handleRun(agent, architectBrief);
              }}
            />
          ) : null}

          {brief?.kind === AX_DESIGNER_SLUG ? (
            <AxDesignerBriefModal
              agent={brief.agent}
              runningId={runningId}
              onClose={() => setBrief(null)}
              onSubmit={(agent, axBrief) => {
                setBrief(null);
                void handleRun(agent, axBrief);
              }}
            />
          ) : null}

          {/* Краулер идёт своим путём: не `handleRun`, а собственный роут —
              роль не зовёт модель, а наполняет базу контактами. */}
          {brief?.kind === CRAWLER_SLUG ? (
            <CrawlerBriefModal
              agent={brief.agent}
              runningId={runningId}
              onClose={() => setBrief(null)}
              onSubmit={(agent, crawlerBrief) => {
                setBrief(null);
                void handleCrawlerRun(agent, crawlerBrief);
              }}
            />
          ) : null}
        </div>
      ) : view === 'audit' ? (
        <div
          id="admin-agents-panel-audit"
          role="tabpanel"
          aria-labelledby="admin-agents-tab-audit"
        >
          <AuditLog />
        </div>
      ) : (
        <div
          id="admin-agents-panel-leads"
          role="tabpanel"
          aria-labelledby="admin-agents-tab-leads"
        >
          <LeadManager hunterAgentId={hunterAgent?.id ?? null} />
        </div>
      )}
    </section>
  );
}
