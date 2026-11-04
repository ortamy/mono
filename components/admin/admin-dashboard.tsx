'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Calendar,
  CreditCard,
  FileText,
  GraduationCap,
  Inbox,
  MessagesSquare,
  Handshake,
  LayoutDashboard,
  ListChecks,
  ListTodo,
  Loader2,
  LogOut,
  Map as MapIcon,
  NotebookPen,
  RefreshCcw,
  Rocket,
  Search,
  Send,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { LanguageToggle } from '@/components/i18n/language-toggle';
import { adminLogout, fetchAdminCro, fetchAdminMetrics, fetchAdminNotifications, fetchAdminOverview, fetchAdminWatchdog } from '@/lib/admin/client';
import type { AdminMetrics } from '@/lib/admin/metrics-types';
import type { AdminNotificationsFeed } from '@/lib/admin/notifications';
import type { AdminOverview } from '@/lib/admin/types';
// Только тип: серверный модуль Watchdog в клиентский бандл попадать не должен.
import type { WatchdogStatus } from '@/lib/admin/watchdog';
import type { CroAlert } from '@/lib/cro/types';
import type { EducationGroup } from '@/lib/education-types';
import { cn } from '@/lib/utils';
// Настройки админки: личные переключатели, живут в localStorage.
import { useAdminSettings } from '@/lib/admin/settings';
import SettingsPanel from './settings-panel';
import { AnalyticsPanel } from './analytics-panel';
import { ActionQueue } from './action-queue';import BacklogPanel from './backlog-panel';
import BlogPanel from './blog-panel';
import { ClientsPanel } from './clients-panel';
import ContentCalendarPanel from './content-calendar-panel';
import CrmPanel from './crm-panel';
import { DialogsPanel } from './dialogs-panel';
import { LeadsPanel } from './leads-panel';
import { PaymentsPanel } from './payments-panel';import EducationPanel from './education-panel';
import { useAdminI18n } from './i18n';
import LeadParser from './lead-parser';
import MigrationsBanner from './migrations-banner';
import { OverviewPanel } from './overview-panel';
import PartnersPanel from './partners-panel';
import { NotificationsPanel } from './notifications-panel';
import { useNotificationSeen } from './use-notification-seen';
import TasksPanel from './tasks-panel';
import AgentsPanel from './agents-panel';
import PipelinePanel from './pipeline-panel';
import RoadmapPanel from './roadmap';
import PromptbooksPanel from './promptbooks-panel';
import { FeatureLogPanel } from './feature-log-panel';

/**
 * Админка: вкладки — обзор, лиды, клиенты, партнёры, аналитика, задачи, агенты,
 * пайплайн Hunter, промптбуки, стратегия, бэклог, блог, контент и обучение.
 *
 * Данные клиентов приходят только из защищённого /api/admin/overview после
 * проверки AdminGate. В исходниках страницы нет ни одного аккаунта: статический
 * каркас безопасно отдавать любому посетителю.
 *
 * «Обучение» — исключение по источнику: markdown-инструкции приходят пропом из
 * Server Component (`lib/education.ts` читает `content/education/*.mdx` на
 * этапе сборки). Поэтому вкладка работает и без API, и в статическом экспорте.
 *
 * Панели остаются смонтированными (`hidden`), чтобы результаты парсера и
 * поисковый запрос не пропадали при переключении вкладок. Партнёры —
 * исключение по загрузке: запрос уходит только когда вкладку открыли.
 *
 * Подписи вкладок, шапки и подвала — из lib/admin-i18n.ts: переключение
 * RU/EN меняет текст на месте, не меняя адрес и не пересоздавая панели.
 */

export type AdminTabId =
  | 'overview'
  | 'notifications'
  | 'leads'
  | 'parser'
  | 'payments'
  | 'dialogs'
  | 'clients'
  | 'projects'
  | 'retainers'
  | 'partners'
  | 'analytics'
  | 'tasks'
  | 'agents'
  | 'pipeline'
  | 'actions'
  | 'promptbooks'
  | 'roadmap'
  | 'backlog'
  | 'blog'
  | 'content'
  | 'education'
  | 'feature-log'
  /** Живёт не в TABS, а в подвале меню над «Выйти»: настройки — не раздел работы. */
  | 'settings';

interface TabDefinition {
  id: AdminTabId;
  icon: LucideIcon;
}

/**
 * Порядок разделов — по приоритету основателя, а не по алфавиту.
 *
 * Сверху то, что приносит деньги и требует решения сегодня: обзор, уведомления,
 * заявки, платежи, затем агентская платформа (агенты → очередь решений),
 * клиенты и диалоги, аналитика, операционка. Контент, стратегия и обучение —
 * ниже: это плановая работа, а не ежедневный сигнал.
 *
 * Инварианты порядка проверяются тестами (`tests/promptbooks.test.mts`:
 * actions → promptbooks → roadmap; `tests/admin-backlog.test.mts`:
 * roadmap → backlog → blog). «Настройки» живут не здесь, а в подвале меню.
 */
const TABS: TabDefinition[] = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'notifications', icon: Bell },
  { id: 'leads', icon: Inbox },
  { id: 'payments', icon: CreditCard },
  { id: 'agents', icon: Bot },
  { id: 'pipeline', icon: Workflow },
  { id: 'actions', icon: Send },
  { id: 'promptbooks', icon: NotebookPen },
  { id: 'roadmap', icon: MapIcon },
  { id: 'backlog', icon: ListTodo },
  { id: 'blog', icon: FileText },
  { id: 'clients', icon: Users },
  { id: 'dialogs', icon: MessagesSquare },
  { id: 'analytics', icon: BarChart3 },
  { id: 'tasks', icon: ListChecks },
  { id: 'content', icon: Calendar },
  { id: 'projects', icon: Briefcase },
  { id: 'retainers', icon: RefreshCcw },
  { id: 'partners', icon: Handshake },
  { id: 'parser', icon: Search },
  { id: 'education', icon: GraduationCap },
  { id: 'feature-log', icon: Rocket },
];

/** Куда вернуть администратора после повторного входа. */
function adminNextPath(path: string): string {
  if (path.startsWith('/admin/analytics')) return '/admin/analytics';
  if (path.startsWith('/admin/leads')) return '/admin/leads';
  if (path.startsWith('/admin/payments')) return '/admin/payments';
  if (path.startsWith('/admin/dialogs')) return '/admin/dialogs';
  if (path.startsWith('/admin/tasks')) return '/admin/tasks';
  if (path.startsWith('/admin/agents')) return '/admin/agents';
  if (path.startsWith('/admin/promptbooks')) return '/admin/promptbooks';
  if (path.startsWith('/admin/roadmap')) return '/admin/roadmap';
  if (path.startsWith('/admin/blog')) return '/admin/blog';
  if (path.startsWith('/admin/content')) return '/admin/content';
  if (path.startsWith('/admin/education')) return '/admin/education';
  return '/admin';
}

export default function AdminDashboard({
  initialTab,
  education,
}: {
  initialTab?: AdminTabId;
  /**
   * Материалы «Обучения», сгруппированные на сервере на этапе сборки. Есть
   * только на /admin/education: остальные страницы не тянут markdown в payload,
   * а клик по вкладке уводит на отдельный адрес.
   */
  education?: EducationGroup[];
}) {
  const router = useRouter();
  const { t } = useAdminI18n();
  const settings = useAdminSettings();
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab ?? 'overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [metricsError, setMetricsError] = useState('');
  const [cro, setCro] = useState<CroAlert | null>(null);
  const [croLoading, setCroLoading] = useState(true);
  const [croError, setCroError] = useState('');
  const [watchdog, setWatchdog] = useState<WatchdogStatus | null>(null);
  const [watchdogLoading, setWatchdogLoading] = useState(true);
  const [watchdogError, setWatchdogError] = useState('');
  const [notificationsFeed, setNotificationsFeed] = useState<AdminNotificationsFeed | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const activeTabCopy = t.shell.tabs[activeTab];
  const notifications = useMemo(
    () => notificationsFeed?.notifications ?? [],
    [notificationsFeed],
  );
  const { unreadCount, highlightedIds, markSeen } = useNotificationSeen(notifications);

  const loadOverview = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      setLoadError('');

      const result = await fetchAdminOverview();

      if (result.ok) {
        setOverview(result.overview);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (result.status === 401) {
        // Кука истекла или её удалили на сервере — возвращаемся к форме.
        const path = typeof window !== 'undefined' ? window.location.pathname : '/admin';
        const next = adminNextPath(path);
        router.replace(`/admin/login?next=${encodeURIComponent(next)}`);
        return;
      }

      setLoadError(result.error);
      setLoading(false);
      setRefreshing(false);
    },
    [router],
  );

  const loadMetrics = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setMetricsLoading(true);
      setMetricsError('');

      const result = await fetchAdminMetrics();

      if (result.ok) {
        setMetrics(result.metrics);
        setMetricsLoading(false);
        return;
      }

      if (result.status === 401) {
        const path = typeof window !== 'undefined' ? window.location.pathname : '/admin';
        const next = adminNextPath(path);
        router.replace(`/admin/login?next=${encodeURIComponent(next)}`);
        return;
      }

      setMetricsError(result.error);
      setMetricsLoading(false);
    },
    [router],
  );

  const loadCro = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setCroLoading(true);
      setCroError('');

      const result = await fetchAdminCro();

      if (result.ok) {
        setCro(result.cro);
        setCroLoading(false);
        return;
      }

      if (result.status === 401) {
        const path = typeof window !== 'undefined' ? window.location.pathname : '/admin';
        const next = adminNextPath(path);
        router.replace(`/admin/login?next=${encodeURIComponent(next)}`);
        return;
      }

      setCroError(result.error);
      setCroLoading(false);
    },
    [router],
  );

  const loadWatchdog = useCallback(
    async (mode: 'initial' | 'refresh') => {
      // Отдельный флаг «refresh» не нужен: баннер показывает время проверки, а
      // не спиннер. Ошибка локальная — обзор клиентов она не скрывает.
      if (mode === 'initial') setWatchdogLoading(true);
      setWatchdogError('');

      const result = await fetchAdminWatchdog();

      if (result.ok) {
        setWatchdog(result.watchdog);
        setWatchdogLoading(false);
        return;
      }

      if (result.status === 401) {
        const path = typeof window !== 'undefined' ? window.location.pathname : '/admin';
        const next = adminNextPath(path);
        router.replace(`/admin/login?next=${encodeURIComponent(next)}`);
        return;
      }

      setWatchdogError(result.error);
      setWatchdogLoading(false);
    },
    [router],
  );

  const loadNotifications = useCallback(
    async (mode: 'initial' | 'refresh') => {
      // Отдельного спиннера у бейджа нет: ошибка локальная, вкладка покажет
      // баннер, а остальные сигналы обзора останутся на месте.
      if (mode === 'initial') setNotificationsLoading(true);
      setNotificationsError('');

      const result = await fetchAdminNotifications();

      if (result.ok) {
        setNotificationsFeed(result.feed);
        setNotificationsLoading(false);
        return;
      }

      if (result.status === 401) {
        const path = typeof window !== 'undefined' ? window.location.pathname : '/admin';
        const next = adminNextPath(path);
        router.replace(`/admin/login?next=${encodeURIComponent(next)}`);
        return;
      }

      setNotificationsError(result.error);
      setNotificationsLoading(false);
    },
    [router],
  );

  useEffect(() => {
    // Загрузку запускаем в следующем тике: синхронный setState в теле эффекта
    // запрещён правилом react-hooks/set-state-in-effect.
    const timer = setTimeout(() => {
      void loadOverview('initial');
      void loadMetrics('initial');
      void loadCro('initial');
      void loadWatchdog('initial');
      void loadNotifications('initial');
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCro, loadMetrics, loadNotifications, loadOverview, loadWatchdog]);

  // Стартовая вкладка из настроек: применяется один раз и только если маршрут
  // сам не задал вкладку (у /admin/<tab> приоритет у адреса).
  const startTabAppliedRef = useRef(false);
  useEffect(() => {
    if (startTabAppliedRef.current) return;
    startTabAppliedRef.current = true;
    if (initialTab) return;

    const candidate = settings.startTab as AdminTabId;
    if (candidate === 'settings') return;
    if (!TABS.some((tab) => tab.id === candidate)) return;
    setActiveTab(candidate);
  }, [initialTab, settings.startTab]);

  function refreshAll() {
    void loadOverview('refresh');
    void loadMetrics('refresh');
    void loadCro('refresh');
    void loadWatchdog('refresh');
    void loadNotifications('refresh');
  }

  function handleSelectTab(tab: AdminTabId) {
    // «Стратегия» — отдельная страница: держим адрес /admin/roadmap, чтобы на
    // неё можно было сослаться. Состояние выставляем до перехода: на самой
    // странице повторный push не меняет URL, и без setActiveTab клик по
    // вкладке после ухода на «Агентов» не вернул бы панель.
    if (tab === 'roadmap') {
      setActiveTab('roadmap');
      if (activeTab !== 'roadmap') router.push('/admin/roadmap');
      return;
    }
    // «Контент» — отдельная страница календаря: держим адрес /admin/content,
    // чтобы на вкладку можно было сослаться.
    if (tab === 'content') {
      setActiveTab('content');
      if (activeTab !== 'content') router.push('/admin/content');
      return;
    }
    // «Обучение» — единственная вкладка со своим контентом: на остальных
    // страницах уводим на /admin/education, чтобы не тащить 400 КБ markdown
    // в payload каждой страницы админки.
    if (tab === 'education' && !education?.length) {
      router.push('/admin/education');
      return;
    }
    setActiveTab(tab);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
    let nextIndex = currentIndex;

    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % TABS.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TABS.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextTab = TABS[nextIndex];
    handleSelectTab(nextTab.id);
    document.getElementById(`admin-tab-${nextTab.id}`)?.focus();
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await adminLogout();
    router.replace('/admin/login');
    router.refresh();
  }

  return (
    <div
      data-admin-shell
      className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased lg:flex"
    >
      <DesktopSidebar
        activeTab={activeTab}
        onSelect={handleSelectTab}
        onKeyDown={handleTabKeyDown}
        onLogout={handleLogout}
        loggingOut={loggingOut}
        unreadCount={unreadCount}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader
          activeTab={activeTab}
          onSelect={handleSelectTab}
          onLogout={handleLogout}
          loggingOut={loggingOut}
          unreadCount={unreadCount}
        />

        <header className="border-b border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-end justify-between gap-4 px-5 pb-6 pt-6 sm:px-8 sm:pt-7">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">
                {t.shell.kicker}
              </p>
              <h1 className="mt-2 text-[26px] font-semibold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                {t.shell.title}
              </h1>
              <p className="mt-2 max-w-[600px] text-[14px] leading-[1.6] text-agentos-muted">
                {activeTabCopy.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {overview && (
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]',
                    overview.storageMode === 'supabase'
                      ? 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText'
                      : 'border-agentos-line bg-agentos-soft text-agentos-muted',
                  )}
                  title={
                    overview.storageMode === 'supabase'
                      ? t.shell.storageSupabaseTitle
                      : t.shell.storageFileTitle
                  }
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      overview.storageMode === 'supabase' ? 'bg-agentos-up' : 'bg-agentos-faint',
                    )}
                    aria-hidden="true"
                  />
                  {overview.storageMode === 'supabase' ? t.shell.storageSupabase : t.shell.storageFile}
                </span>
              )}
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                <ShieldCheck size={12} strokeWidth={1.8} className="text-agentos-upText" aria-hidden="true" />
                {t.shell.access}
              </span>
              <LanguageToggle label={t.common.languageLabel} />
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-6 sm:px-8">
          {/*
            Баннер миграций — над вкладками, на каждой странице админки: пропущенная
            SQL-миграция ломает 500-ми именно админские данные, и узнать о ней
            нужно раньше, чем откроется упавшая вкладка.
          */}
          <MigrationsBanner />

          <div
            id="admin-panel-overview"
            role="tabpanel"
            aria-labelledby="admin-tab-overview"
            tabIndex={-1}
            hidden={activeTab !== 'overview'}
            className="outline-none"
          >
            <OverviewPanel
              overview={overview}
              metrics={metrics}
              metricsLoading={metricsLoading}
              metricsError={metricsError}
              loading={loading}
              refreshing={refreshing || metricsLoading}
              error={loadError}
              onRefresh={refreshAll}
              onNavigate={setActiveTab}
            />
          </div>

          <div
            id="admin-panel-notifications"
            role="tabpanel"
            aria-labelledby="admin-tab-notifications"
            tabIndex={-1}
            hidden={activeTab !== 'notifications'}
            className="outline-none"
          >
            <NotificationsPanel
              active={activeTab === 'notifications'}
              feed={notificationsFeed}
              loading={notificationsLoading}
              error={notificationsError}
              onRefresh={() => void loadNotifications('refresh')}
              onNavigate={handleSelectTab}
              hasUnread={unreadCount > 0}
              highlightedIds={highlightedIds}
              onSeen={markSeen}
              cro={cro}
              croLoading={croLoading}
              croError={croError}
              watchdog={watchdog}
              watchdogLoading={watchdogLoading}
              watchdogError={watchdogError}
            />
          </div>

          <div
            id="admin-panel-leads"
            role="tabpanel"
            aria-labelledby="admin-tab-leads"
            tabIndex={-1}
            hidden={activeTab !== 'leads'}
            className="outline-none"
          >
            <LeadsPanel active={activeTab === 'leads'} />
          </div>

          <div
            id="admin-panel-parser"
            role="tabpanel"
            aria-labelledby="admin-tab-parser"
            tabIndex={-1}
            hidden={activeTab !== 'parser'}
            className="outline-none"
          >
            <section aria-labelledby="admin-heading-parser">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2
                    id="admin-heading-parser"
                    className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
                  >
                    {t.shell.tabs.parser.title}
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
                    {t.shell.leadsHint}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
                  {t.shell.leadsBadge}
                </span>
              </div>
              <LeadParser />
            </section>
          </div>

          <div
            id="admin-panel-payments"
            role="tabpanel"
            aria-labelledby="admin-tab-payments"
            tabIndex={-1}
            hidden={activeTab !== 'payments'}
            className="outline-none"
          >
            <PaymentsPanel active={activeTab === 'payments'} />
          </div>

          <div
            id="admin-panel-dialogs"
            role="tabpanel"
            aria-labelledby="admin-tab-dialogs"
            tabIndex={-1}
            hidden={activeTab !== 'dialogs'}
            className="outline-none"
          >
            <DialogsPanel active={activeTab === 'dialogs'} />
          </div>

          <div
            id="admin-panel-clients"
            role="tabpanel"
            aria-labelledby="admin-tab-clients"
            tabIndex={-1}
            hidden={activeTab !== 'clients'}
            className="outline-none"
          >
            <ClientsPanel
              rows={overview?.accounts ?? []}
              loading={loading}
              refreshing={refreshing}
              error={loadError}
              onRefresh={() => void loadOverview('refresh')}
            />
          </div>

          <div
            id="admin-panel-projects"
            role="tabpanel"
            aria-labelledby="admin-tab-projects"
            tabIndex={-1}
            hidden={activeTab !== 'projects'}
            className="outline-none"
          >
            <CrmPanel view="projects" active={activeTab === 'projects'} />
          </div>

          <div
            id="admin-panel-retainers"
            role="tabpanel"
            aria-labelledby="admin-tab-retainers"
            tabIndex={-1}
            hidden={activeTab !== 'retainers'}
            className="outline-none"
          >
            <CrmPanel view="retainers" active={activeTab === 'retainers'} />
          </div>

          <div
            id="admin-panel-partners"
            role="tabpanel"
            aria-labelledby="admin-tab-partners"
            tabIndex={-1}
            hidden={activeTab !== 'partners'}
            className="outline-none"
          >
            <PartnersPanel active={activeTab === 'partners'} />
          </div>

          <div
            id="admin-panel-analytics"
            role="tabpanel"
            aria-labelledby="admin-tab-analytics"
            tabIndex={-1}
            hidden={activeTab !== 'analytics'}
            className="outline-none"
          >
            <AnalyticsPanel
              metrics={metrics}
              loading={metricsLoading}
              refreshing={refreshing || metricsLoading}
              error={metricsError}
              onRefresh={refreshAll}
            />
          </div>

          <div
            id="admin-panel-tasks"
            role="tabpanel"
            aria-labelledby="admin-tab-tasks"
            tabIndex={-1}
            hidden={activeTab !== 'tasks'}
            className="outline-none"
          >
            <TasksPanel active={activeTab === 'tasks'} />
          </div>

          <div
            id="admin-panel-agents"
            role="tabpanel"
            aria-labelledby="admin-tab-agents"
            tabIndex={-1}
            hidden={activeTab !== 'agents'}
            className="outline-none"
          >
            <AgentsPanel
              active={activeTab === 'agents'}
              onOpenActions={() => handleSelectTab('actions')}
            />
          </div>

          <div
            id="admin-panel-pipeline"
            role="tabpanel"
            aria-labelledby="admin-tab-pipeline"
            tabIndex={-1}
            hidden={activeTab !== 'pipeline'}
            className="outline-none"
          >
            <PipelinePanel active={activeTab === 'pipeline'} />
          </div>

          <div
            id="admin-panel-actions"
            role="tabpanel"
            aria-labelledby="admin-tab-actions"
            tabIndex={-1}
            hidden={activeTab !== 'actions'}
            className="outline-none"
          >
            <ActionQueue active={activeTab === 'actions'} />
          </div>

          <div
            id="admin-panel-promptbooks"
            role="tabpanel"
            aria-labelledby="admin-tab-promptbooks"
            tabIndex={-1}
            hidden={activeTab !== 'promptbooks'}
            className="outline-none"
          >
            <PromptbooksPanel active={activeTab === 'promptbooks'} />
          </div>

          <div
            id="admin-panel-roadmap"
            role="tabpanel"
            aria-labelledby="admin-tab-roadmap"
            tabIndex={-1}
            hidden={activeTab !== 'roadmap'}
            className="outline-none"
          >
            <RoadmapPanel />
          </div>

          <div
            id="admin-panel-backlog"
            role="tabpanel"
            aria-labelledby="admin-tab-backlog"
            tabIndex={-1}
            hidden={activeTab !== 'backlog'}
            className="outline-none"
          >
            {/* Read-only roadmap: запрос уходит только при открытии вкладки. */}
            <BacklogPanel active={activeTab === 'backlog'} />
          </div>

          <div
            id="admin-panel-blog"
            role="tabpanel"
            aria-labelledby="admin-tab-blog"
            tabIndex={-1}
            hidden={activeTab !== 'blog'}
            className="outline-none"
          >
            <BlogPanel active={activeTab === 'blog'} />
          </div>

          <div
            id="admin-panel-content"
            role="tabpanel"
            aria-labelledby="admin-tab-content"
            tabIndex={-1}
            hidden={activeTab !== 'content'}
            className="outline-none"
          >
            <ContentCalendarPanel active={activeTab === 'content'} />
          </div>

          <div
            id="admin-panel-education"
            role="tabpanel"
            aria-labelledby="admin-tab-education"
            tabIndex={-1}
            hidden={activeTab !== 'education'}
            className="outline-none"
          >
            <EducationPanel groups={education ?? []} />
          </div>

          <div
            id="admin-panel-feature-log"
            role="tabpanel"
            aria-labelledby="admin-tab-feature-log"
            tabIndex={-1}
            hidden={activeTab !== 'feature-log'}
            className="outline-none"
          >
            <FeatureLogPanel />
          </div>

          {/*
            «Настройки» — не раздел работы, поэтому их нет в TABS: пункт меню
            живёт в подвале сайдбара над «Выйти», а панель — здесь.
          */}
          <div
            id="admin-panel-settings"
            role="tabpanel"
            aria-labelledby="admin-tab-settings"
            tabIndex={-1}
            hidden={activeTab !== 'settings'}
            className="outline-none"
          >
            <SettingsPanel
              tabs={TABS.map((tab) => ({ id: tab.id, label: t.shell.tabs[tab.id].label }))}
            />
          </div>
        </main>

        <footer className="border-t border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-2 px-5 py-4 text-[11px] text-agentos-subtle sm:px-8">
            <span>{t.shell.footerBrand}</span>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {t.common.clientDashboard}
              <ArrowUpRight size={12} strokeWidth={1.7} aria-hidden="true" />
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}

function DesktopSidebar({
  activeTab,
  onSelect,
  onKeyDown,
  onLogout,
  loggingOut,
  unreadCount,
}: {
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onLogout: () => void;
  loggingOut: boolean;
  unreadCount: number;
}) {
  const { t } = useAdminI18n();

  return (
    <aside
      aria-label={t.shell.sidebarAria}
      className="sticky top-0 hidden h-dvh w-[268px] shrink-0 flex-col border-r border-agentos-line bg-agentos-card lg:flex"
    >
      <div className="flex h-[68px] shrink-0 flex-col justify-center border-b border-agentos-line px-5">
        <Link
          href="/admin"
          className="text-[17px] font-semibold tracking-[-0.6px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-card"
        >
          mono.<span className="text-agentos-muted"> / admin</span>
        </Link>
      </div>

      <div className="shrink-0 border-b border-agentos-line px-4 py-4">
        <div className="flex items-center gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-agentos-ink text-white"
            aria-hidden="true"
          >
            <ShieldCheck size={15} strokeWidth={1.8} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium leading-tight text-agentos-ink">
              {t.shell.panelTitle}
            </span>
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-agentos-subtle">
              {t.shell.panelCaption}
            </span>
          </span>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-0 overflow-y-auto px-3 py-5">
        <p className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
          {t.shell.sections}
        </p>
        <div
          role="tablist"
          aria-label={t.shell.sectionsAria}
          aria-orientation="vertical"
          className="flex w-full flex-col gap-0.5"
          onKeyDown={onKeyDown}
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;

            return (
              <button
                key={tab.id}
                id={`admin-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`admin-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelect(tab.id)}
                className={cn(
                  'group relative flex w-full items-center justify-start gap-3 rounded-control px-3 py-2.5 text-left text-[13px] transition-colors duration-200',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  isActive
                    ? 'bg-agentos-soft font-medium text-agentos-ink'
                    : 'text-agentos-muted hover:bg-agentos-soft/60 hover:text-agentos-ink',
                )}
              >
                <Icon
                  size={16}
                  strokeWidth={1.7}
                  aria-hidden="true"
                  className={cn(
                    'transition-colors duration-200',
                    isActive ? 'text-agentos-ink' : 'text-agentos-subtle group-hover:text-agentos-ink',
                  )}
                />
                <span className="flex-1">{t.shell.tabs[tab.id].label}</span>
                {tab.id === 'notifications' && unreadCount > 0 && (
                  <span
                    title={t.notifications.unread(unreadCount)}
                    className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-agentos-ink px-1 text-[10px] font-medium tabular-nums text-white"
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
                {isActive && <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="shrink-0 border-t border-agentos-line p-3">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 rounded-control px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <LayoutDashboard size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.common.clientDashboard}
          <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" className="ml-auto text-agentos-subtle" />
        </Link>
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-control px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <ArrowLeft size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.common.backToSite}
        </Link>
        {/*
          «Настройки» стоят ровно над «Выйти»: это последний пункт перед уходом,
          как в обычных панелях, и не отвлекает от ежедневных разделов.
        */}
        <button
          type="button"
          id="admin-tab-settings"
          aria-controls="admin-panel-settings"
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          onClick={() => onSelect('settings')}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-[12px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
            activeTab === 'settings'
              ? 'bg-agentos-soft font-medium text-agentos-ink'
              : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
          )}
        >
          <SettingsIcon size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.shell.tabs.settings.label}
        </button>
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          className="mt-1 flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
        >
          {loggingOut ? (
            <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
          )}
          {t.shell.logout}
        </button>
        <p className="px-3 pt-3 text-[10px] text-agentos-subtle">{t.shell.copyright}</p>
      </div>
    </aside>
  );
}

function MobileHeader({
  activeTab,
  onSelect,
  onLogout,
  loggingOut,
  unreadCount,
}: {
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  onLogout: () => void;
  loggingOut: boolean;
  unreadCount: number;
}) {
  const { t } = useAdminI18n();

  return (
    <div className="sticky top-0 z-30 border-b border-agentos-line bg-agentos-bg/90 backdrop-blur lg:hidden">
      <div className="flex h-14 items-center justify-between gap-2 px-4">
        <Link
          href="/admin"
          className="text-[16px] font-semibold tracking-[-0.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          mono.<span className="text-agentos-muted"> / admin</span>
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle label={t.common.languageLabel} />
          <button
            type="button"
            onClick={() => onSelect('settings')}
            aria-label={t.shell.tabs.settings.label}
            title={t.shell.tabs.settings.title}
            className="flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <SettingsIcon size={15} strokeWidth={1.7} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            aria-label={t.shell.logoutAria}
            title={t.shell.logoutTitle}
            className="flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
          >
            {loggingOut ? (
              <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
            ) : (
              <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <nav aria-label={t.shell.sectionsMobileAria} className="flex gap-1 overflow-x-auto px-3 pb-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTab;

          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelect(tab.id)}
              className={cn(
                'inline-flex h-10 shrink-0 items-center gap-2 rounded-control px-3 text-[12px] font-medium transition-colors duration-200',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                isActive
                  ? 'bg-agentos-ink text-white'
                  : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
              )}
            >
              <Icon size={14} strokeWidth={1.7} aria-hidden="true" />
              {t.shell.tabs[tab.id].label}
              {tab.id === 'notifications' && unreadCount > 0 && (
                <span
                  title={t.notifications.unread(unreadCount)}
                  className={cn(
                    'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-medium tabular-nums',
                    isActive ? 'bg-white text-agentos-ink' : 'bg-agentos-ink text-white',
                  )}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
