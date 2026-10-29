'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Cable,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  Settings,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { DashboardTabId } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { currentSnapshot, type AuthSnapshot } from '@/lib/accounts/browser';
import { DEMO_EMAIL } from '@/lib/accounts/demo';
import { FREE_DIALOGS, onboardingDone, type AccountUsage } from '@/lib/accounts/types';
import { LanguageToggle } from '@/components/i18n/language-toggle';
import { DialogsPanel } from './dialogs-panel';
import { KnowledgePanel } from './knowledge-panel';
import { LeadsTable } from './leads-table';
import { OverviewPanel } from './overview-panel';
import { OnboardingFlow } from './onboarding-flow';
import { SettingsPanel } from './settings-panel';
import { IntegrationsPanel } from './integrations-panel';
import { useDashboardI18n } from './i18n';

interface TabDefinition {
  id: DashboardTabId;
  icon: LucideIcon;
}

/**
 * Вкладки кабинета: здесь только идентификатор и иконка.
 * Подписи и описания живут в словаре (lib/dashboard-i18n.ts), поэтому
 * переключение языка не пересоздаёт навигацию, а просто меняет тексты.
 */
const TABS: TabDefinition[] = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'knowledge', icon: BookOpen },
  { id: 'dialogs', icon: MessageSquare },
  { id: 'leads', icon: Users },
  { id: 'integrations', icon: Cable },
  { id: 'settings', icon: Settings },
];

const SUPPORT_URL = 'https://t.me/mono_supporty';

/** Пока аккаунт грузится — нейтральный расход, чтобы панели не падали на `undefined`. */
const EMPTY_USAGE: AccountUsage = {
  used: 0,
  limit: FREE_DIALOGS,
  remaining: FREE_DIALOGS,
  exhausted: false,
  plan: 'free',
};

/**
 * Кабинет клиента на реальном аккаунте.
 *
 * Настоящие данные живут здесь и передаются панелям пропсами: имя компании,
 * ключ, домен и расход диалогов. Раньше они были захардкожены в
 * lib/dashboard-mock.ts — панели не знали про аккаунт.
 *
 * Онбординг открывается поверх кабинета, если хотя бы один из трёх шагов не
 * пройден (`onboardingDone` в lib/accounts/types.ts). Прогресс шагов хранится
 * в аккаунте, поэтому возврат и перезагрузка его не сбрасывают.
 *
 * Язык интерфейса (RU/EN) — состояние контекста, а не адрес: переключатель в
 * шапке меняет тексты на месте, выбор сохраняется в localStorage
 * (components/i18n/language-provider.tsx).
 */
export default function DashboardShell({
  initialTab = 'overview',
}: {
  /** Стартовая вкладка: /dashboard/integrations открывает панель интеграций. */
  initialTab?: DashboardTabId;
}) {
  const { t } = useDashboardI18n();
  const [activeTab, setActiveTab] = useState<DashboardTabId>(initialTab);
  const [snapshot, setSnapshot] = useState<AuthSnapshot | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [forcedOnboarding, setForcedOnboarding] = useState(false);
  const active = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];

  const account = snapshot?.account ?? null;
  const usage = snapshot?.usage ?? EMPTY_USAGE;
  // Моки живут только в демо-аккаунте и только с явной плашкой: показывать
  // Dental House и «Анну Ковалёву» клиенту как его кабинет нельзя (P0-03).
  const demo = account?.email === DEMO_EMAIL;
  // У платного тарифа пробег не ограничен, поэтому «Осталось 0» — ложь:
  // считаем не остаток, а факт оплаты.
  const paid = usage.plan !== 'free';

  /** Свежий снимок аккаунта: после сохранения онбординга кабинет обязан обновиться. */
  const refresh = useCallback(async () => {
    const next = await currentSnapshot();
    setSnapshot(next);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    currentSnapshot()
      .then((next) => {
        if (cancelled) return;
        setSnapshot(next);
        if (next?.account && !onboardingDone(next.account.onboarding)) {
          setShowOnboarding(true);
        }
      })
      .catch(() => {
        // AuthGate уже проверил сессию; здесь молча оставляем пустой расход.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Переход по вкладке из кнопки внутри панели («Настройки виджета» и т.п.).
   * После смены фокус нельзя оставлять на кнопке в уже скрытой панели —
   * переносим его на саму панель, чтобы клавиатура продолжала путь с нового экрана.
   */
  function navigate(tab: DashboardTabId) {
    setActiveTab(tab);
    window.requestAnimationFrame(() => {
      document.getElementById(`panel-${tab}`)?.focus({ preventScroll: true });
    });
  }

  /**
   * Панели — это вкладки, поэтому клавиатура должна работать как в табах:
   * стрелки переключают, Home/End прыгают к краям. Без этого фокус остаётся
   * на кнопке, но содержимое не меняется — классическая ловушка.
   */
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
    document.getElementById(`tab-${nextTab.id}`)?.focus();
  }

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased lg:flex">
      <MobileNav activeTab={activeTab} onSelect={setActiveTab} monogram={account?.clinicName} />
      <DesktopSidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        onKeyDown={handleTabKeyDown}
        clinicName={account?.clinicName}
        domain={account?.domain}
        plan={account?.plan}
        onReplayOnboarding={() => {
          setForcedOnboarding(true);
          setShowOnboarding(true);
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-end justify-between gap-4 px-5 pb-6 pt-6 sm:px-8 sm:pt-7">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">{t.header.kicker}</p>
              <h1 className="mt-2 text-[26px] font-semibold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                {t.nav[activeTab]}
              </h1>
              <p className="mt-2 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">{t.tabs[activeTab]}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Переключатель языка стоит рядом с состоянием аккаунта, а не в
                  меню: это единственный контрол шапки, которым пользуются повторно.
                  Язык меняет тексты на месте — адрес и сессия остаются прежними. */}
              <LanguageToggle label={t.nav.languageLabel} />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                <span
                  className={cn('h-1.5 w-1.5 rounded-full', usage.exhausted ? 'bg-agentos-down' : 'bg-agentos-up')}
                  aria-hidden="true"
                />
                {paid
                  ? t.header.badgeUnlimited
                  : usage.exhausted
                    ? t.header.badgeExhausted
                    : t.header.badgeRemaining(usage.remaining)}
              </span>
            </div>
          </div>
        </header>

        {/* Плашка честности нужна только мок-режиму (статическая витрина без
            API): там аккаунт живёт в localStorage этого браузера, и ключ из
            скрипта сервер не знает — виджет на сайте отвечать не будет.
            В серверном режиме данные настоящие, и плашка только путала бы. */}
        {snapshot?.mode === 'mock' && (
          <div className="border-b border-agentos-line bg-agentos-card/60">
            <div className="mx-auto w-full max-w-[1120px] px-5 py-2.5 sm:px-8">
              <p className="text-[12px] leading-[1.6] text-agentos-muted">
                <span className="font-medium text-agentos-ink">{t.nav.demoModeTitle}</span> {t.nav.demoModeText}
              </p>
            </div>
          </div>
        )}

        {/* Демо-аккаунт на сервере: данные в «Диалогах» и «Заявках» вымышлены.
            Плашка обязательна, иначе клиент примет Dental House за свой кабинет. */}
        {demo && snapshot?.mode !== 'mock' && (
          <div className="border-b border-agentos-line bg-agentos-card/60">
            <div className="mx-auto w-full max-w-[1120px] px-5 py-2.5 sm:px-8">
              <p className="text-[12px] leading-[1.6] text-agentos-muted">
                <span className="font-medium text-agentos-ink">{t.nav.demoAccountTitle}</span> {t.nav.demoAccountText}
              </p>
            </div>
          </div>
        )}

        <main id="main-content" className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-5 sm:px-8 lg:py-6">
          {/* Все панели остаются смонтированными: так несохранённый текст в базе
              знаний и позиция прокрутки переживают переключение вкладок. */}
          <div
            id="panel-overview"
            role="tabpanel"
            aria-labelledby="tab-overview"
            tabIndex={-1}
            hidden={activeTab !== 'overview'}
            className="outline-none"
          >
            <OverviewPanel
              onNavigate={navigate}
              apiKey={account?.apiKey ?? ''}
              account={account}
              usage={usage}
              demo={demo}
            />
          </div>
          <div
            id="panel-knowledge"
            role="tabpanel"
            aria-labelledby="tab-knowledge"
            tabIndex={-1}
            hidden={activeTab !== 'knowledge'}
            className="outline-none"
          >
            <KnowledgePanel account={account} onSaved={refresh} />
          </div>
          <div
            id="panel-dialogs"
            role="tabpanel"
            aria-labelledby="tab-dialogs"
            tabIndex={-1}
            hidden={activeTab !== 'dialogs'}
            className="outline-none"
          >
            {/* Моки — только демо-аккаунт (с плашкой выше). Реальному клиенту
                показывать чужую переписку нельзя, а своего списка диалогов в
                API пока нет: до появления API честнее пустое состояние. */}
            {demo ? (
              <DialogsPanel onNavigate={navigate} />
            ) : (
              <EmptyPanel title={t.empty.dialogsTitle} description={t.empty.dialogsText} />
            )}
          </div>
          <div
            id="panel-leads"
            role="tabpanel"
            aria-labelledby="tab-leads"
            tabIndex={-1}
            hidden={activeTab !== 'leads'}
            className="outline-none"
          >
            {demo ? (
              <LeadsTable />
            ) : (
              <EmptyPanel title={t.empty.leadsTitle} description={t.empty.leadsText} />
            )}
          </div>
          <div
            id="panel-integrations"
            role="tabpanel"
            aria-labelledby="tab-integrations"
            tabIndex={-1}
            hidden={activeTab !== 'integrations'}
            className="outline-none"
          >
            <IntegrationsPanel
              key={account?.id ?? 'pending'}
              account={account}
              onSaved={refresh}
            />
          </div>
          <div
            id="panel-settings"
            role="tabpanel"
            aria-labelledby="tab-settings"
            tabIndex={-1}
            hidden={activeTab !== 'settings'}
            className="outline-none"
          >
            {/* key: панель монтируется до загрузки аккаунта. Без пересоздания
                после ответа currentSnapshot поля остаются пустыми — их state
                инициализируется один раз из ещё null-пропса. */}
            <SettingsPanel key={account?.id ?? 'pending'} account={account} onSaved={refresh} />
          </div>
        </main>

        <footer className="border-t border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-2 px-5 py-4 text-[11px] text-agentos-subtle sm:px-8">
            <span>{t.nav.footerBrand}</span>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="-my-1 py-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              {t.nav.footerSupport}
            </a>
          </div>
        </footer>
      </div>

      {/* Онбординг: открывается поверх кабинета, пока не пройдены все три шага. */}
      {showOnboarding && (
        <OnboardingFlow
          onComplete={() => {
            setShowOnboarding(false);
            setForcedOnboarding(false);
            refresh();
          }}
          onClose={forcedOnboarding ? () => setShowOnboarding(false) : undefined}
        />
      )}
    </div>
  );
}

/** Пустое состояние вкладки: у нового аккаунта ещё нет ни диалогов, ни заявок. */
function EmptyPanel({ title, description }: { title: string; description: string }) {
  return (
    <section className="rounded-agentos border border-agentos-line bg-agentos-card px-5 py-14 text-center sm:px-6">
      <p className="text-[15px] font-medium tracking-[-0.2px] text-agentos-ink">{title}</p>
      <p className="mx-auto mt-2 max-w-[440px] text-[13px] leading-[1.6] text-agentos-muted">{description}</p>
    </section>
  );
}

function DesktopSidebar({
  activeTab,
  onSelect,
  onKeyDown,
  clinicName,
  domain,
  plan,
  onReplayOnboarding,
}: {
  activeTab: DashboardTabId;
  onSelect: (tab: DashboardTabId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  clinicName?: string;
  domain?: string;
  plan?: string;
  onReplayOnboarding: () => void;
}) {
  const { t } = useDashboardI18n();
  const name = clinicName?.trim() || t.nav.accountFallback;
  const initial = name.slice(0, 1).toUpperCase();

  return (
    <aside
      aria-label={t.nav.cabinetAria}
      className="sticky top-0 hidden h-dvh w-[268px] shrink-0 flex-col border-r border-agentos-line bg-agentos-card lg:flex"
    >
      <div className="flex h-[68px] shrink-0 items-center border-b border-agentos-line px-5">
        <Link
          href="/"
          className="text-[17px] font-semibold tracking-[-0.6px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-card"
        >
          mono.
          <span className="text-agentos-muted"> {t.nav.cabinetCaption}</span>
        </Link>
      </div>

      <div className="shrink-0 border-b border-agentos-line px-4 py-4">
        <div className="flex items-center gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-agentos-ink text-[11px] font-semibold text-white"
            aria-hidden="true"
          >
            {initial}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium leading-tight text-agentos-ink">{name}</span>
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-agentos-subtle">
              {domain || t.nav.plan(plan || 'free')}
            </span>
          </span>
        </div>
      </div>

      {/* flex-col/gap-0/w-full здесь обязательны: глобальное правило `nav` в globals.css
          задаёт display:flex и gap:32px, из-за чего подпись «Кабинет» и список ссылок
          вставали в строку, а не друг под другом. */}
      <nav className="flex flex-1 flex-col gap-0 overflow-y-auto px-3 py-5">
        <p className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
          {t.nav.cabinet}
        </p>
        <div
          role="tablist"
          aria-label={t.nav.sectionsAria}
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
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`panel-${tab.id}`}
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
                <span className="flex-1">{t.nav[tab.id]}</span>
                {isActive && <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onReplayOnboarding}
          className="mt-2 flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <BookOpen size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.nav.setupWizard}
        </button>
      </nav>

      <div className="shrink-0 border-t border-agentos-line p-3">
        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <LifeBuoy size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.nav.support}
          <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" className="ml-auto text-agentos-subtle" />
        </a>
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <ArrowLeft size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.nav.backToSite}
        </Link>
        <p className="px-3 pt-3 text-[10px] text-agentos-subtle">© 2026 mono.</p>
      </div>
    </aside>
  );
}

function MobileNav({
  activeTab,
  onSelect,
  monogram,
}: {
  activeTab: DashboardTabId;
  onSelect: (tab: DashboardTabId) => void;
  monogram?: string;
}) {
  const { t } = useDashboardI18n();
  const listRef = useRef<HTMLElement>(null);

  /**
   * Пять разделов не влезают в 390 px, поэтому лента прокручивается. Без этого
   * эффекта активная вкладка могла оказаться за правым краем: выбрал «Настройки»
   * — и не видишь, что выбрал.
   */
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeTab]);

  return (
    <div className="sticky top-0 z-30 border-b border-agentos-line bg-agentos-bg/90 backdrop-blur lg:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link
          href="/"
          className="text-[16px] font-semibold tracking-[-0.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          mono.
          <span className="text-agentos-muted"> {t.nav.cabinetCaption}</span>
        </Link>
        {/* На телефоне сайдбара нет, поэтому переключатель языка живёт в верхней
            полосе — рядом с монограммой аккаунта. */}
        <div className="flex items-center gap-2">
          <LanguageToggle label={t.nav.languageLabel} />
          <span
            className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-agentos-ink text-[11px] font-semibold text-white"
            aria-hidden="true"
          >
            {(monogram?.trim() || 'M').slice(0, 1).toUpperCase()}
          </span>
        </div>
      </div>
      <nav
        ref={listRef}
        aria-label={t.nav.sectionsMobileAria}
        className="flex gap-1 overflow-x-auto px-3 pb-2"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTab;

          return (
            <button
              key={tab.id}
              type="button"
              data-active={isActive}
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
              {t.nav[tab.id]}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
