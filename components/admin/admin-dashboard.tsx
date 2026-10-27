'use client';

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Bot,
  FileText,
  Handshake,
  LayoutDashboard,
  ListChecks,
  Loader2,
  LogOut,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { adminLogout, fetchAdminMetrics, fetchAdminOverview } from '@/lib/admin/client';
import type { AdminMetrics } from '@/lib/admin/metrics-types';
import type { AdminOverview } from '@/lib/admin/types';
import { cn } from '@/lib/utils';
import { AnalyticsPanel } from './analytics-panel';
import BlogPanel from './blog-panel';
import { ClientsPanel } from './clients-panel';
import LeadParser from './lead-parser';
import { OverviewPanel } from './overview-panel';
import PartnersPanel from './partners-panel';
import TasksPanel from './tasks-panel';
import AgentsPanel from './agents-panel';

/**
 * Админка: вкладки — обзор, лиды, клиенты, партнёры и аналитика.
 *
 * Данные клиентов приходят только из защищённого /api/admin/overview после
 * проверки AdminGate. В исходниках страницы нет ни одного аккаунта: статический
 * каркас безопасно отдавать любому посетителю.
 *
 * Панели остаются смонтированными (`hidden`), чтобы результаты парсера и
 * поисковый запрос не пропадали при переключении вкладок. Партнёры —
 * исключение по загрузке: запрос уходит только когда вкладку открыли.
 */

type AdminTabId = 'overview' | 'leads' | 'clients' | 'partners' | 'analytics' | 'tasks' | 'agents' | 'blog';

interface TabDefinition {
  id: AdminTabId;
  label: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

const TABS: TabDefinition[] = [
  {
    id: 'overview',
    label: 'Обзор',
    icon: LayoutDashboard,
    title: 'Обзор',
    description:
      'Что требует внимания сегодня: новые регистрации, исчерпанный лимит, выключенные виджеты и очередь эскалаций.',
  },
  {
    id: 'leads',
    label: 'Лиды (Парсер)',
    icon: Search,
    title: 'Лиды (Парсер)',
    description:
      'Проверяем сайты на уже установленные чат-виджеты и находим поводы предложить замену на AI-консьержа.',
  },
  {
    id: 'clients',
    label: 'Клиенты',
    icon: Users,
    title: 'Клиенты',
    description:
      'Все аккаунты self-serve: клиника, тариф, израсходованные диалоги и состояние виджета.',
  },
  {
    id: 'partners',
    label: 'Партнёры',
    icon: Handshake,
    title: 'Партнёры',
    description:
      'Партнёрская программа: кто привёл клиник, сколько начислено и кому уже выплачено.',
  },
  {
    id: 'analytics',
    label: 'Аналитика',
    icon: BarChart3,
    title: 'Аналитика',
    description:
      'MRR, конверсия Free→Paid, воронка, диалоги, HITL, LLM-токены и активность парсера — из собственной базы.',
  },
  {
    id: 'tasks',
    label: 'Задачи',
    icon: ListChecks,
    title: 'Задачи агентов',
    description:
      'Что запускать, когда и с каким результатом: расписание, ручной запуск и история выполнений.',
  },
  {
    id: 'agents',
    label: 'Агенты',
    icon: Bot,
    title: 'Агенты',
    description:
      'Исполнители задач: кто свободен, кто работает и что каждый сделал в последний раз.',
  },
  {
    id: 'blog',
    label: 'Блог',
    icon: FileText,
    title: 'Блог',
    description:
      'Статьи в Supabase: AI-черновик, ручная правка, публикация. Пост попадает на сайт сразу после сохранения.',
  },
];

/** Куда вернуть администратора после повторного входа. */
function adminNextPath(path: string): string {
  if (path.startsWith('/admin/analytics')) return '/admin/analytics';
  if (path.startsWith('/admin/leads')) return '/admin/leads';
  if (path.startsWith('/admin/tasks')) return '/admin/tasks';
  if (path.startsWith('/admin/agents')) return '/admin/agents';
  if (path.startsWith('/admin/blog')) return '/admin/blog';
  return '/admin';
}

export default function AdminDashboard({ initialTab = 'overview' }: { initialTab?: AdminTabId }) {  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [metricsError, setMetricsError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const active = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];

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

  useEffect(() => {
    // Загрузку запускаем в следующем тике: синхронный setState в теле эффекта
    // запрещён правилом react-hooks/set-state-in-effect.
    const timer = setTimeout(() => {
      void loadOverview('initial');
      void loadMetrics('initial');
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMetrics, loadOverview]);

  function refreshAll() {
    void loadOverview('refresh');
    void loadMetrics('refresh');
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
    setActiveTab(nextTab.id);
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
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased lg:flex">
      <DesktopSidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        onKeyDown={handleTabKeyDown}
        onLogout={handleLogout}
        loggingOut={loggingOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader
          activeTab={activeTab}
          onSelect={setActiveTab}
          onLogout={handleLogout}
          loggingOut={loggingOut}
        />

        <header className="border-b border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-end justify-between gap-4 px-5 pb-6 pt-6 sm:px-8 sm:pt-7">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">
                Внутренние инструменты · админка
              </p>
              <h1 className="mt-2 text-[26px] font-semibold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                Панель управления mono
              </h1>
              <p className="mt-2 max-w-[600px] text-[14px] leading-[1.6] text-agentos-muted">
                {active.description}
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
                      ? 'Аккаунты, лиды и находки парсера читаются из Supabase'
                      : 'Supabase недоступен или миграция не выполнена — используется файловый fallback'
                  }
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      overview.storageMode === 'supabase' ? 'bg-agentos-up' : 'bg-agentos-faint',
                    )}
                    aria-hidden="true"
                  />
                  {overview.storageMode === 'supabase' ? 'Хранилище: Supabase' : 'Хранилище: файл'}
                </span>
              )}
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                <ShieldCheck size={12} strokeWidth={1.8} className="text-agentos-upText" aria-hidden="true" />
                Доступ: администратор
              </span>
            </div>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-6 sm:px-8">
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
            id="admin-panel-leads"
            role="tabpanel"
            aria-labelledby="admin-tab-leads"
            tabIndex={-1}
            hidden={activeTab !== 'leads'}
            className="outline-none"
          >
            <section aria-labelledby="admin-heading-leads">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2
                    id="admin-heading-leads"
                    className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
                  >
                    {TABS[1].title}
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-[1.6] text-agentos-muted">
                    Сайт с плохим ботом — повод предложить замену. Проверка идёт по исходному HTML.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
                  Только внутренние проверки
                </span>
              </div>
              <LeadParser />
            </section>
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
            <AgentsPanel active={activeTab === 'agents'} />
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
        </main>

        <footer className="border-t border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-2 px-5 py-4 text-[11px] text-agentos-subtle sm:px-8">
            <span>mono. · внутренние инструменты</span>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              Клиентский кабинет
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
}: {
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  return (
    <aside
      aria-label="Админка mono"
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-agentos-ink text-white"
            aria-hidden="true"
          >
            <ShieldCheck size={15} strokeWidth={1.8} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium leading-tight text-agentos-ink">
              Панель управления
            </span>
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-agentos-subtle">
              Внутренний доступ
            </span>
          </span>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-0 overflow-y-auto px-3 py-5">
        <p className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
          Разделы
        </p>
        <div
          role="tablist"
          aria-label="Разделы админки"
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
                  'group relative flex w-full items-center justify-start gap-3 rounded-[6px] px-3 py-2.5 text-left text-[13px] transition-colors duration-200',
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
                <span className="flex-1">{tab.label}</span>
                {isActive && <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="shrink-0 border-t border-agentos-line p-3">
        <Link
          href="/dashboard"
          className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <LayoutDashboard size={15} strokeWidth={1.7} aria-hidden="true" />
          Клиентский кабинет
          <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" className="ml-auto text-agentos-subtle" />
        </Link>
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <ArrowLeft size={15} strokeWidth={1.7} aria-hidden="true" />
          На сайт
        </Link>
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          className="mt-1 flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
        >
          {loggingOut ? (
            <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
          )}
          Выйти
        </button>
        <p className="px-3 pt-3 text-[10px] text-agentos-subtle">© 2026 mono.</p>
      </div>
    </aside>
  );
}

function MobileHeader({
  activeTab,
  onSelect,
  onLogout,
  loggingOut,
}: {
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  return (
    <div className="sticky top-0 z-30 border-b border-agentos-line bg-agentos-bg/90 backdrop-blur lg:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link
          href="/admin"
          className="text-[16px] font-semibold tracking-[-0.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          mono.<span className="text-agentos-muted"> / admin</span>
        </Link>
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          aria-label="Выйти из админки"
          title="Выйти"
          className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-agentos-line text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
        >
          {loggingOut ? (
            <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
          )}
        </button>
      </div>
      <nav aria-label="Разделы админки — мобильные" className="flex gap-1 overflow-x-auto px-3 pb-2">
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
                'inline-flex h-10 shrink-0 items-center gap-2 rounded-[6px] px-3 text-[12px] font-medium transition-colors duration-200',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                isActive
                  ? 'bg-agentos-ink text-white'
                  : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
              )}
            >
              <Icon size={14} strokeWidth={1.7} aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
