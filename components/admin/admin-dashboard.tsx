'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Calendar,
  ChevronDown,
  CreditCard,
  Database,
  FileText,
  Filter,
  Gauge,
  GraduationCap,
  Inbox,
  MessagesSquare,
  Handshake,
  LayoutDashboard,
  ListChecks,
  ListTodo,
  Map as MapIcon,
  NotebookPen,
  Radar,
  RefreshCcw,
  Rocket,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Waypoints,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { adminLogout, fetchAdminCro, fetchAdminMetrics, fetchAdminNotifications, fetchAdminOverview, fetchAdminWatchdog } from '@/lib/admin/client';
import type { AdminMetrics } from '@/lib/admin/metrics-types';
import type { AdminNotificationsFeed } from '@/lib/admin/notifications';
import type { AdminOverview } from '@/lib/admin/types';
// Только тип: серверный модуль Watchdog в клиентский бандл попадать не должен.
import type { WatchdogStatus } from '@/lib/admin/watchdog';
import type { CroAlert } from '@/lib/cro/types';
import type { DocGroup } from '@/lib/docs-types';
import type { EducationGroup } from '@/lib/education-types';
import { cn } from '@/lib/utils';
import { DocsReader } from '@/components/docs/DocsReader';
// Настройки админки: личные переключатели, живут в localStorage.
import { getAdminSettings, updateAdminSettings, useAdminSettings } from '@/lib/admin/settings';
import { AdminTopBar } from './admin-top-bar';
import SettingsPanel from './settings-panel';
import { AnalyticsPanel } from './analytics-panel';
import { ActionQueue } from './action-queue';import BacklogPanel from './backlog-panel';import ChatPanel from './chat-panel';
import ContentCenterPanel from './content-center-panel';
import { ClientsPanel } from './clients-panel';
import CrmPanel from './crm-panel';
import { DialogsPanel } from './dialogs-panel';
import { LeadsPanel } from './leads-panel';
import { PaymentsPanel } from './payments-panel';
import { AgentOpsPanel } from './agentops-panel';
import EducationPanel from './education-panel';
import FunnelsPanel from './funnels-panel';
import { useAdminI18n } from './i18n';
import LeadParser from './lead-parser';
import { OverviewPanel } from './overview-panel';
import PartnersPanel from './partners-panel';
import { NotificationsPanel } from './notifications-panel';
import { useNotificationSeen } from './use-notification-seen';
import TasksPanel from './tasks-panel';
import AgentsPanel from './agents-panel';
import PipelinePanel from './pipeline-panel';
import RoadmapPanel from './roadmap';
import PromptbooksPanel from './promptbooks-panel';
import CompetitorsPanel from './competitors-panel';
import DatasetsPanel from './datasets-panel';
import { FeatureLogPanel } from './feature-log-panel';

/**
 * Редактор графов грузится отдельно: React Flow и его CSS не нужны ни одной
 * другой вкладке админки. `ssr: false` — холст работает только в браузере.
 */
const PipelinesPanel = dynamic(() => import('./pipelines/pipelines-panel'), {
  ssr: false,
  loading: () => (
    <div className="h-[540px] animate-pulse rounded-agentos border border-agentos-line bg-agentos-soft" />
  ),
});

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
  | 'agentops'
  | 'funnels'
  | 'dialogs'
  | 'clients'
  | 'projects'
  | 'retainers'
  | 'partners'
  | 'analytics'
  | 'tasks'
  | 'agents'
  | 'pipeline'
  | 'pipelines'
  | 'actions'
  | 'promptbooks'
  | 'roadmap'
  | 'backlog'
  | 'chat'
  | 'competitors'
  | 'datasets'
  | 'blog'
  | 'content'
  | 'education'
  | 'feature-log'
  /**
   * Документация — справочный раздел, а не ежедневная работа: вкладки в TABS
   * нет, пункт меню живёт в подвале сайдбара над «Настройками». Отдельный id
   * нужен для активного состояния, маршрута и возврата после логина.
   */
  | 'docs'
  /** Живёт не в TABS, а в подвале меню над «Выйти»: настройки — не раздел работы. */
  | 'settings';

interface TabDefinition {
  id: AdminTabId;
  icon: LucideIcon;
  /** Скрытая вкладка: остаётся в типах/deep links, но не в сайдбаре. */
  hidden?: boolean;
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
  { id: 'agentops', icon: Gauge },
  { id: 'funnels', icon: Filter },
  { id: 'agents', icon: Bot },
  { id: 'pipeline', icon: Workflow },
  { id: 'pipelines', icon: Waypoints },
  { id: 'actions', icon: Send },
  { id: 'promptbooks', icon: NotebookPen },
  { id: 'roadmap', icon: MapIcon },
  { id: 'backlog', icon: ListTodo },
  // Чат — рабочий инструмент основателя, а не справочный раздел: стоит рядом
  // с бэклогом, чтобы решения и их обсуждение открывались в одном месте.
  { id: 'chat', icon: Sparkles },
  { id: 'competitors', icon: Radar },
  { id: 'datasets', icon: Database },
  // «Блог» больше не отдельный пункт меню: Контент-центр объединил его с
  // календарём. Строка остаётся скрытой, чтобы deep links и i18n-ключи не
  // ломались; `hidden` отфильтрован из сайдбара.
  { id: 'content', icon: Calendar },
  { id: 'blog', icon: FileText, hidden: true },
  { id: 'clients', icon: Users },
  { id: 'dialogs', icon: MessagesSquare },
  { id: 'analytics', icon: BarChart3 },
  { id: 'tasks', icon: ListChecks },
  { id: 'projects', icon: Briefcase },
  { id: 'retainers', icon: RefreshCcw },
  { id: 'partners', icon: Handshake },
  { id: 'parser', icon: Search },
  { id: 'education', icon: GraduationCap },
  { id: 'feature-log', icon: Rocket },
];

const TAB_IDS = new Set<AdminTabId>(TABS.map((tab) => tab.id));

/**
 * Рабочая навигация — то, что всегда видно в сайдбаре без раскрытия.
 * Остальные разделы сворачиваются в группу «Все разделы», чтобы основной
 * список не растягивался, но ни один раздел не терялся.
 */
const WORK_TAB_IDS = new Set<AdminTabId>([
  'overview',
  'agents',
  'pipeline',
  'actions',
  'promptbooks',
  'roadmap',
]);

/**
 * Канонический адрес вкладки.
 *
 * Рабочие разделы открываются на /admin?tab=<id> и не пересоздают панель:
 * это то же дерево, поэтому результаты парсера и фильтры не теряются. У
 * «Настроек» и «Документации» свой экран: им не нужна общая панель, зато нужна
 * ссылка, и markdown-контент приходит только на их маршрут.
 */
function tabPath(tab: AdminTabId): string {
  if (tab === 'overview') return '/admin/';
  if (tab === 'settings') return '/admin/settings/';
  if (tab === 'docs') return '/admin/docs/';
  if (tab === 'backlog') return '/admin/backlog/';
  if (tab === 'chat') return '/admin/chat/';
  if (tab === 'competitors') return '/admin/competitors/';
  if (tab === 'content') return '/admin/content/';
  if (tab === 'agentops') return '/admin/agentops/';
  if (tab === 'pipelines') return '/admin/pipelines/';
  // Старый «Блог» слился с Контент-центром; ссылки ведут на новый адрес.
  if (tab === 'blog') return '/admin/content/';
  return `/admin/?tab=${tab}`;
}

/** В проекте включён trailingSlash: сравнения путей делаем без хвостового «/». */
function normalizeAdminPath(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** Вкладка из `?tab=`: неизвестное значение игнорируем, а не падаем на обзор. */
function tabFromSearch(search: string): AdminTabId | null {
  const value = new URLSearchParams(search).get('tab');
  if (value === 'blog') return 'content';
  return value && TAB_IDS.has(value as AdminTabId) ? (value as AdminTabId) : null;
}

/** Отдельные адреса разделов: нужны для «назад» после клиентской навигации. */
const TAB_FROM_PATH: Record<string, AdminTabId> = {
  '/admin': 'overview',
  '/admin/settings': 'settings',
  '/admin/docs': 'docs',
  '/admin/analytics': 'analytics',
  '/admin/leads': 'leads',
  '/admin/payments': 'payments',
  '/admin/agentops': 'agentops',
  '/admin/funnels': 'funnels',
  '/admin/dialogs': 'dialogs',
  '/admin/tasks': 'tasks',
  '/admin/agents': 'agents',
  '/admin/pipelines': 'pipelines',
  '/admin/promptbooks': 'promptbooks',
  '/admin/roadmap': 'roadmap',
  '/admin/backlog': 'backlog',
  '/admin/chat': 'chat',
  '/admin/competitors': 'competitors',
  '/admin/blog': 'content',
  '/admin/content': 'content',
  '/admin/education': 'education',
};

/**
 * Вкладка по адресу. Подстраницы относятся к родительской вкладке:
 * `/admin/agents/aeo/<id>` — отчёт AEO-Агента, он живёт внутри «Агентов»,
 * поэтому боковое меню и «назад» подсвечивают именно её, а не обзор.
 */
function tabFromPath(path: string): AdminTabId | null {
  const exact = TAB_FROM_PATH[path];
  if (exact) return exact;
  if (path.startsWith('/admin/agents/aeo')) return 'agents';
  if (path.startsWith('/admin/competitors')) return 'competitors';
  if (path.startsWith('/admin/blog')) return 'content';
  if (path.startsWith('/admin/content')) return 'content';
  return null;
}

/** Куда вернуть администратора после повторного входа: путь и открытую вкладку. */
function adminNextPath(path: string): string {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const withSearch = (base: string) => (base === '/admin' ? `${base}${search}` : base);

  if (path.startsWith('/admin/settings')) return withSearch('/admin/settings');
  if (path.startsWith('/admin/docs')) return withSearch('/admin/docs');
  if (path.startsWith('/admin/analytics')) return withSearch('/admin/analytics');
  if (path.startsWith('/admin/leads')) return withSearch('/admin/leads');
  if (path.startsWith('/admin/payments')) return withSearch('/admin/payments');
  if (path.startsWith('/admin/funnels')) return withSearch('/admin/funnels');
  if (path.startsWith('/admin/dialogs')) return withSearch('/admin/dialogs');
  if (path.startsWith('/admin/tasks')) return withSearch('/admin/tasks');
  if (path.startsWith('/admin/agents')) return withSearch('/admin/agents');
  if (path.startsWith('/admin/pipelines')) return withSearch('/admin/pipelines');
  if (path.startsWith('/admin/promptbooks')) return withSearch('/admin/promptbooks');
  if (path.startsWith('/admin/roadmap')) return withSearch('/admin/roadmap');
  if (path.startsWith('/admin/backlog')) return `/admin/backlog${search}`;
  if (path.startsWith('/admin/chat')) return withSearch('/admin/chat');
  if (path.startsWith('/admin/competitors')) return `/admin/competitors${search}`;
  if (path.startsWith('/admin/blog')) return withSearch('/admin/blog');
  if (path.startsWith('/admin/content')) return withSearch('/admin/content');
  if (path.startsWith('/admin/education')) return withSearch('/admin/education');
  return withSearch('/admin');
}

export default function AdminDashboard({
  initialTab,
  education,
  docs,
}: {
  initialTab?: AdminTabId;
  /**
   * Материалы «Обучения», сгруппированные на сервере на этапе сборки. Есть
   * только на /admin/education: остальные страницы не тянут markdown в payload,
   * а клик по вкладке уводит на отдельный адрес.
   */
  education?: EducationGroup[];
  /**
   * Документация из `docs/`, собранная на сервере на этапе сборки. Есть только
   * на /admin/docs по той же причине: ~3,5 МБ HTML не должны попадать в
   * payload каждой страницы админки.
   */
  docs?: DocGroup[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useAdminI18n();
  const settings = useAdminSettings();
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab ?? 'overview');
  // Скрытые разделы не рендерятся в меню, но остаются в TABS: иначе сломались
  // бы прямые ссылки, стрелки клавиатуры и порядок, закреплённый тестами.
  const visibleTabs = useMemo(
    () =>
      TABS.filter(
        (tab) =>
          !tab.hidden &&
          (tab.id === 'overview' || !settings.hiddenTabs.includes(tab.id)),
      ),
    [settings.hiddenTabs],
  );
  // Рабочая навигация всегда сверху; остальное — в группе «Все разделы».
  const workTabs = useMemo(
    () => visibleTabs.filter((tab) => WORK_TAB_IDS.has(tab.id)),
    [visibleTabs],
  );
  const moreTabs = useMemo(
    () => visibleTabs.filter((tab) => !WORK_TAB_IDS.has(tab.id)),
    [visibleTabs],
  );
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

  // Вкладка на старте: адрес важнее настройки. /admin?tab=... и /admin/<tab>
  // выигрывают у «Стартовой вкладки», иначе ссылку нельзя было бы отправить.
  // setState уходит в следующий тик: синхронный вызов в теле эффекта запрещён
  // правилом react-hooks/set-state-in-effect и вызывал бы лишний рендер.
  const startTabAppliedRef = useRef(false);
  useEffect(() => {
    if (startTabAppliedRef.current) return;

    const fromQuery = tabFromSearch(window.location.search);
    if (fromQuery) {
      const timer = setTimeout(() => {
        startTabAppliedRef.current = true;
        setActiveTab(fromQuery);
      }, 0);
      return () => clearTimeout(timer);
    }

    if (initialTab) return;

    // Читаем стор напрямую: хук на первом рендере отдаёт серверный дефолт, и
    // эффект успел бы применить «Обзор» до гидратации localStorage.
    const stored = getAdminSettings();
    const rawCandidate = (stored.startTab === 'last' ? stored.lastTab : stored.startTab) as AdminTabId;
    // Старый старт «Блог» после слияния открывает Контент-центр, а не пустую
    // вкладку: скрытый id не должен ломать сохранённую настройку.
    const candidate: AdminTabId = rawCandidate === 'blog' ? 'content' : rawCandidate;
    if (candidate === 'settings') return;
    if (!TAB_IDS.has(candidate)) return;
    if (stored.hiddenTabs.includes(candidate)) return;

    const timer = setTimeout(() => {
      startTabAppliedRef.current = true;
      setActiveTab(candidate);

      // Стартовая вкладка — тоже адрес: иначе /admin показывает «Заявки», а
      // ссылка говорит «Обзор», и F5 меняет ответ. Адрес ведум сами: на первом
      // монтировании клиентский router ещё не применяет replace (проверено), а
      // панель уже переключена. Дальше вкладки используют тот же history API.
      if (candidate !== 'overview' && typeof window !== 'undefined') {
        window.history.replaceState(window.history.state, '', tabPath(candidate));
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [initialTab, settings.startTab, settings.lastTab, settings.hiddenTabs]);

  // Назад/вперёд в браузере: App Router меняет путь, а вкладка — состояние.
  // Синхронизируем её с адресом, иначе «назад» оставляет открытой ту панель,
  // с которой ушли.
  useEffect(() => {
    function syncTabFromLocation() {
      const fromQuery = tabFromSearch(window.location.search);
      if (fromQuery) {
        setActiveTab(fromQuery);
        return;
      }

      const fromPath = tabFromPath(normalizeAdminPath(window.location.pathname));
      if (fromPath) {
        setActiveTab(fromPath);
        return;
      }

      // Прямой адрес раздела, которого нет в карте (например, новая страница
      // админки): остаёмся на вкладке, с которой страница смонтирована.
      if (initialTab) setActiveTab(initialTab);
      else setActiveTab('overview');
    }

    window.addEventListener('popstate', syncTabFromLocation);
    return () => window.removeEventListener('popstate', syncTabFromLocation);
  }, [initialTab]);

  function refreshAll() {
    void loadOverview('refresh');
    void loadMetrics('refresh');
    void loadCro('refresh');
    void loadWatchdog('refresh');
    void loadNotifications('refresh');
  }

  function handleSelectTab(tab: AdminTabId) {
    // Повторный клик по активной вкладке не должен пересоздавать панель.
    if (tab === activeTab) return;

    const currentPath = normalizeAdminPath(
      typeof window !== 'undefined' ? window.location.pathname : pathname,
    );

    // «Обучение» и «Документация» — разделы со своим контентом: на остальных
    // страницах уводим на их маршрут, чтобы не тащить markdown в payload каждой
    // страницы админки (~960 КБ и ~3,5 МБ соответственно).
    if (tab === 'education' && !education?.length) {
      if (currentPath !== '/admin/education') router.push('/admin/education');
      return;
    }

    if (tab === 'docs' && !docs?.length) {
      if (currentPath !== '/admin/docs') router.push('/admin/docs/');
      return;
    }

    setActiveTab(tab);

    // lastTab — источник для startTab = 'last'. «Настройки» и «Документация» —
    // не рабочие разделы, поэтому запоминаем последнюю именно рабочую вкладку.
    if (tab !== 'settings' && tab !== 'docs') updateAdminSettings({ lastTab: tab });

    if (typeof window === 'undefined') return;

    // Адрес ведёт SPA, а не Next router: панели остаются смонтированными, а
    // router.replace на первом монтировании игнорируется. Сравнение — по
    // location, потому что pathname из Next после history.pushState устарел.
    const target = tabPath(tab);
    const targetPath = target.split('?')[0];
    const targetQuery = target.includes('?') ? `?${target.split('?').slice(1).join('?')}` : '';
    const targetNormalized = `${normalizeAdminPath(targetPath)}${targetQuery}`;
    const current = `${currentPath}${window.location.search}`;

    if (current !== targetNormalized) {
      window.history.pushState(window.history.state, '', target);
      window.scrollTo(0, 0);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>, list: TabDefinition[]) {
    if (list.length === 0) return;

    const currentIndex = list.findIndex((tab) => tab.id === activeTab);
    const startIndex = currentIndex === -1 ? 0 : currentIndex;
    let nextIndex = startIndex;

    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (startIndex + 1) % list.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (startIndex - 1 + list.length) % list.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = list.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextTab = list[nextIndex];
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
        tabs={workTabs}
        moreTabs={moreTabs}
        activeTab={activeTab}
        onSelect={handleSelectTab}
        onKeyDown={handleTabKeyDown}
        unreadCount={unreadCount}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/*
          Верхний хром — один липкий блок: компактная панель и (только на
          мобильном) лента разделов. Так контент начинается сразу под ней, а не
          после «страницы внутри страницы» из надзаголовка, H1 и описания.
        */}
        <div className="sticky top-0 z-30 bg-agentos-bg">
          <AdminTopBar
            title={activeTabCopy.title}
            storageMode={overview?.storageMode ?? null}
            loggingOut={loggingOut}
            onOpenDocs={() => handleSelectTab('docs')}
            onOpenSettings={() => handleSelectTab('settings')}
            onLogout={handleLogout}
          />
          <MobileHeader
            tabs={workTabs}
            moreTabs={moreTabs}
            activeTab={activeTab}
            onSelect={handleSelectTab}
            unreadCount={unreadCount}
          />
        </div>

        <main id="main-content" className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-6 pt-4 sm:px-6">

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
              onNavigate={handleSelectTab}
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
            id="admin-panel-agentops"
            role="tabpanel"
            aria-labelledby="admin-tab-agentops"
            tabIndex={-1}
            hidden={activeTab !== 'agentops'}
            className="outline-none"
          >
            <AgentOpsPanel active={activeTab === 'agentops'} />
          </div>

          <div
            id="admin-panel-funnels"
            role="tabpanel"
            aria-labelledby="admin-tab-funnels"
            tabIndex={-1}
            hidden={activeTab !== 'funnels'}
            className="outline-none"
          >
            <FunnelsPanel active={activeTab === 'funnels'} />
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
            id="admin-panel-pipelines"
            role="tabpanel"
            aria-labelledby="admin-tab-pipelines"
            tabIndex={-1}
            hidden={activeTab !== 'pipelines'}
            className="outline-none"
          >
            {/*
              Единственная панель, которая не остаётся смонтированной: она
              живёт на отдельном маршруте, а её состояние — большой React Flow
              холст. При уходе с вкладки маршрут меняется и состояние всё равно
              теряется, поэтому держать скрытый холст в памяти не нужно.
            */}
            {activeTab === 'pipelines' ? <PipelinesPanel active /> : null}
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
            id="admin-panel-chat"
            role="tabpanel"
            aria-labelledby="admin-tab-chat"
            tabIndex={-1}
            hidden={activeTab !== 'chat'}
            className="outline-none"
          >
            {/* История грузится при первом открытии вкладки, не на каждом экране. */}
            <ChatPanel active={activeTab === 'chat'} />
          </div>

          <div
            id="admin-panel-competitors"
            role="tabpanel"
            aria-labelledby="admin-tab-competitors"
            tabIndex={-1}
            hidden={activeTab !== 'competitors'}
            className="outline-none"
          >
            <CompetitorsPanel active={activeTab === 'competitors'} />
          </div>

          <div
            id="admin-panel-datasets"
            role="tabpanel"
            aria-labelledby="admin-tab-datasets"
            tabIndex={-1}
            hidden={activeTab !== 'datasets'}
            className="outline-none"
          >
            <DatasetsPanel active={activeTab === 'datasets'} />
          </div>

          <div
            id="admin-panel-content"
            role="tabpanel"
            aria-labelledby="admin-tab-content"
            tabIndex={-1}
            hidden={activeTab !== 'content'}
            className="outline-none"
          >
            <ContentCenterPanel active={activeTab === 'content'} />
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
            «Документация» — справочный раздел, поэтому её нет в TABS: пункт
            меню живёт в подвале сайдбара над «Настройками». Клик с другой
            вкладки уводит на /admin/docs: markdown (~3,5 МБ HTML) приходит
            только на этот маршрут.
          */}
          <div
            id="admin-panel-docs"
            role="tabpanel"
            aria-labelledby="admin-tab-docs"
            tabIndex={-1}
            hidden={activeTab !== 'docs'}
            className="outline-none"
          >
            {activeTab === 'docs' && docs?.length ? <DocsReader groups={docs} /> : null}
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
              storageMode={overview?.storageMode ?? null}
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
  tabs,
  moreTabs,
  activeTab,
  onSelect,
  onKeyDown,
  unreadCount,
}: {
  tabs: TabDefinition[];
  moreTabs: TabDefinition[];
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>, list: TabDefinition[]) => void;
  unreadCount: number;
}) {
  const { t } = useAdminI18n();
  const [moreOpen, setMoreOpen] = useState(() =>
    moreTabs.some((tab) => tab.id === activeTab),
  );

  // Прямая ссылка или `?tab=` открыли раздел из «Все разделы» — раскрываем
  // группу, чтобы активная вкладка не осталась невидимой.
  useEffect(() => {
    if (moreTabs.some((tab) => tab.id === activeTab)) setMoreOpen(true);
  }, [activeTab, moreTabs]);

  const renderTab = (tab: TabDefinition) => {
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
  };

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
          onKeyDown={(event) => onKeyDown(event, tabs)}
        >
          {tabs.map(renderTab)}
        </div>

        {moreTabs.length > 0 && (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              className="flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.14em] text-agentos-subtle transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <ChevronDown
                size={14}
                strokeWidth={1.7}
                aria-hidden="true"
                className={cn('transition-transform duration-200', moreOpen && 'rotate-180')}
              />
              {t.shell.allSections}
            </button>
            {moreOpen && (
              <div
                role="tablist"
                aria-label={t.shell.allSections}
                aria-orientation="vertical"
                className="mt-1 flex w-full flex-col gap-0.5"
                onKeyDown={(event) => onKeyDown(event, moreTabs)}
              >
                {moreTabs.map(renderTab)}
              </div>
            )}
          </div>
        )}
      </nav>
    </aside>
  );
}

/**
 * Мобильная лента разделов — только переключатель, без бренда и кнопок:
 * они живут в общей верхней панели, чтобы не дублировать 56 px хрома.
 */
function MobileHeader({
  tabs,
  moreTabs,
  activeTab,
  onSelect,
  unreadCount,
}: {
  tabs: TabDefinition[];
  moreTabs: TabDefinition[];
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  unreadCount: number;
}) {
  const { t } = useAdminI18n();
  const [moreOpen, setMoreOpen] = useState(false);

  // Прямая ссылка открыла раздел из «Все разделы» — показываем вторую ленту.
  useEffect(() => {
    if (moreTabs.some((tab) => tab.id === activeTab)) setMoreOpen(true);
  }, [activeTab, moreTabs]);

  const renderChip = (tab: TabDefinition) => {
    const Icon = tab.icon;
    const isActive = tab.id === activeTab;

    return (
      <button
        key={tab.id}
        type="button"
        aria-pressed={isActive}
        onClick={() => onSelect(tab.id)}
        className={cn(
          'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-[11px] font-medium transition-colors duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
          isActive
            ? 'bg-agentos-ink text-white'
            : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
        )}
      >
        <Icon size={13} strokeWidth={1.7} aria-hidden="true" />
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
  };

  return (
    <nav
      aria-label={t.shell.sectionsMobileAria}
      className="border-b border-agentos-line bg-agentos-bg px-3 py-1.5 lg:hidden"
    >
      <div className="flex gap-1 overflow-x-auto">
        {tabs.map(renderChip)}
        {moreTabs.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-[11px] font-medium transition-colors duration-200',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
              moreOpen
                ? 'bg-agentos-ink text-white'
                : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
            )}
          >
            <ChevronDown
              size={13}
              strokeWidth={1.7}
              aria-hidden="true"
              className={cn('transition-transform duration-200', moreOpen && 'rotate-180')}
            />
            {t.shell.allSections}
          </button>
        )}
      </div>
      {moreOpen && moreTabs.length > 0 && (
        <div className="mt-1 flex gap-1 overflow-x-auto">
          {moreTabs.map(renderChip)}
        </div>
      )}
    </nav>
  );
}
