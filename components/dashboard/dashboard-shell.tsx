'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Cable,
  FolderKanban,
  History,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  Network,
  Settings,
  ShieldCheck,
  Terminal,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { DashboardTabId, DashboardViewId } from '@/lib/dashboard-mock';
import { PARTNER_TAB_IDS, fallbackTabForTier, startTabForTier } from '@/lib/dashboard-tabs';
import { dashboardScopeOf, tabIdsForScope } from '@/lib/dashboard-scope';
import { cn } from '@/lib/utils';
import { currentSnapshot, type AuthSnapshot } from '@/lib/accounts/browser';
import { DEMO_EMAIL } from '@/lib/accounts/demo';
import {
  FREE_DIALOGS,
  dashboardTierOf,
  type AccountPlan,
  type AccountUsage,
  type DashboardTier,
} from '@/lib/accounts/types';
import { LanguageToggle } from '@/components/i18n/language-toggle';
import ThemeToggle from '@/components/theme-toggle';
import { ControlPlane } from './control-plane';
import { useDashboardSession } from './dashboard-session';
import DevPlanToggle, { PARTNER_VIEW, useSimulatedPlan } from './dev-plan-toggle';
import { DialogsPanel } from './dialogs-panel';
import { EnterpriseAgentsPanel } from './enterprise-agents-panel';
import { EnterpriseOverviewPanel } from './enterprise-overview-panel';
import { EnterpriseProjectsPanel } from './enterprise-projects-panel';
import { KnowledgePanel } from './knowledge-panel';
import { LeadsTable } from './leads-table';
import { MidMarketApprovalsPanel } from './midmarket-approvals-panel';
import { MidMarketOutcomesPanel } from './midmarket-outcomes-panel';
import { MidMarketOverviewPanel } from './midmarket-overview-panel';
import { RealDialogsPanel } from './real-dialogs-panel';
import { RealLeadsPanel } from './real-leads-panel';
import { OverviewPanel } from './overview-panel';
import { OnboardingFlow } from './onboarding-flow';
import { PartnerPreviewPanel } from './partner-preview-panel';
import { SettingsPanel } from './settings-panel';
import { IntegrationsPanel } from './integrations-panel';
import { useDashboardI18n } from './i18n';

interface TabDefinition {
  id: DashboardViewId;
  icon: LucideIcon;
}

/**
 * Иконки вкладок. Набор вкладок по сегменту живёт в `lib/dashboard-tabs.ts` —
 * это правило доступа, его тестируют отдельно; здесь только визуальная опора.
 */
const TAB_ICONS: Record<DashboardViewId, LucideIcon> = {
  overview: LayoutDashboard,
  knowledge: BookOpen,
  dialogs: MessageSquare,
  leads: Users,
  integrations: Cable,
  'control-plane': Terminal,
  agents: Network,
  projects: FolderKanban,
  approvals: ShieldCheck,
  outcomes: TrendingUp,
  settings: Settings,
  // Партнёрский демо-вид: клиенты и выплаты. Набор вкладок для него — в
  // `lib/dashboard-tabs.ts` (`PARTNER_TAB_IDS`), здесь только иконки.
  'my-clients': Users,
  payouts: Wallet,
};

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
 * Один маршрут обслуживает два продукта:
 *
 *   free / start / growth — SMB: операционные вкладки консьержа;
 *   mid                  — Mid-Market: агенты, одобрения и результаты;
 *   enterprise           — Enterprise: Control Plane вдобавок к остальному.
 *
 * Ветка выбирается по `dashboardTierOf(account.dashboardTier, account.plan)`, а
 * не по email или поддомену: сегмент — единственный источник правды для
 * навигации, и его отдаёт `/api/account/me`. Панели чужого сегмента не
 * рендерятся вовсе (не `hidden`, а отсутствуют в дереве), поэтому консоль
 * физически не попадает в разметку SMB-аккаунта.
 *
 * В шапке рядом с языком и темой живёт переключатель имитации сегмента
 * (`dev-plan-toggle.tsx`): он меняет только вид, не аккаунт. Переключатель
 * доступен и в продакшене — им пользуются на демо, чтобы показать все ветки
 * кабинета на одном аккаунте.
 *
 * Кроме сегментов переключатель умеет «Партнёрство»: это демо-вид отдельного
 * продукта `/partners/dashboard`. Сегмент аккаунта он не подменяет, но заменяет
 * набор вкладок: вместо клиентских разделов сайдбар показывает «Обзор», «Мои
 * клиенты», «Выплаты» и «Настройки». «Обзор» рисует `PartnerPreviewPanel` с
 * мок-данными и ссылками на настоящий вход, а «Мои клиенты» и «Выплаты» пока
 * пустые состояния. Демо показывает партнёрский кабинет, не делая вид, что
 * клиентская сессия даёт доступ к чужим начислениям.
 *
 * Пока снимок аккаунта не получен, кабинет не рисует ни одну из веток: вместо
 * этого показывается скелетон. Иначе сегмент по умолчанию (`smb`) сначала
 * отрисовывал SMB, и enterprise-клиент видел вспышку чужого интерфейса.
 *
 * Настоящие данные живут здесь и передаются панелям пропсами: имя компании,
 * ключ, домен и расход диалогов. Мастер настройки больше не открывается сам:
 * он доступен из меню («Мастер настройки»), а необязательный чек-лист на
 * «Обзоре» ведёт клиента по шагам, не блокируя кабинет.
 */
export default function DashboardShell({
  initialTab = 'overview',
}: {
  /** Стартовая вкладка: /dashboard/integrations открывает панель интеграций. */
  initialTab?: DashboardTabId;
}) {
  const { t } = useDashboardI18n();
  // AuthGate уже проверил сессию и получил снимок; берём его как начальное
  // состояние. Так сегмент известен на первом рендере — без повторного запроса
  // и без вспышки SMB-кабинета у enterprise-аккаунта.
  const session = useDashboardSession();
  const [snapshot, setSnapshot] = useState<AuthSnapshot | null>(session);
  const [selectedTab, setSelectedTab] = useState<DashboardViewId | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [forcedOnboarding, setForcedOnboarding] = useState(false);

  // Имитация вида для демо: `null` — сегмент задаёт аккаунт, `partner` — демо
  // партнёрского кабинета (не сегмент: у него своя сессия и свой API).
  const simulatedView = useSimulatedPlan();
  const partnerView = simulatedView === PARTNER_VIEW;

  const account = snapshot?.account ?? null;
  const usage = snapshot?.usage ?? EMPTY_USAGE;
  const accountPlan: AccountPlan = account?.plan ?? 'free';
  const accountTier: DashboardTier = dashboardTierOf(account?.dashboardTier, accountPlan);
  // Партнёрский вид не подменяет сегмент: панели и API аккаунта под ним не
  // рендерятся, но сегмент нужен для возврата к клиентскому кабинету. Вкладки
  // у партнёра свои — партнёрский кабинет это другой продукт.
  const simulatedTier: DashboardTier | null = simulatedView === PARTNER_VIEW ? null : simulatedView;
  const tier: DashboardTier = simulatedTier ?? accountTier;
  const enterprise = tier === 'enterprise';
  const midmarket = tier === 'mid';

  /**
   * Скоуп аккаунта поверх сегмента: сегмент отвечает, какой продукт куплен, а
   * скоуп — чей это бизнес. HR-демо Дианы покупает Mid-Market, но клинических
   * вкладок и ролей у него нет. Скоуп считается после имитации сегмента, чтобы
   * демо-переключатель вида продолжал работать на одном аккаунте.
   */
  const scope = dashboardScopeOf(account);

  /**
   * Вкладки: партнёрский демо-вид получает свой короткий набор (`PARTNER_TAB_IDS`),
   * клиентские сегменты — обычный набор аккаунта. Наборы живут в
   * `lib/dashboard-tabs.ts`, здесь только иконки.
   */
  const tabs: TabDefinition[] = (partnerView ? PARTNER_TAB_IDS : tabIdsForScope(tier, scope)).map(
    (id) => ({ id, icon: TAB_ICONS[id] }),
  );

  /** Свежий снимок аккаунта: после сохранения онбординга кабинет обязан обновиться. */
  const refresh = useCallback(async () => {
    const next = await currentSnapshot();
    setSnapshot(next);
    return next;
  }, []);

  useEffect(() => {
    // Снимок пришёл из AuthGate — повторять `/api/account/me` на монтировании
    // незачем, он только что ответил.
    if (session) return;

    // Кабинет смонтирован без AuthGate (например, в изолированном тесте):
    // грузим снимок сами, а до ответа показываем скелетон.
    let cancelled = false;
    currentSnapshot()
      .then((next) => {
        if (cancelled) return;
        setSnapshot(next);
      })
      .catch(() => {
        // AuthGate уже проверил сессию; здесь молча оставляем пустой расход.
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  /**
   * Какую вкладку показать: выбор пользователя, иначе стартовую для сегмента.
   *
   * Enterprise по умолчанию открывает Control Plane, Mid и SMB — «Обзор».
   * Глубокие ссылки (/dashboard/settings) сохраняются. Если выбранная вкладка
   * не существует в текущем сегменте (переключили имитацию или enterprise-
   * клиент открыл /dashboard/integrations), берём безопасную стартовую
   * вкладку сегмента, а не пустой экран.
   *
   * У партнёрского демо-вида старт и fallback свои — «Обзор»: Control Plane и
   * операционные разделы клиента ему не принадлежат.
   */
  const modeStart: DashboardViewId = partnerView ? 'overview' : startTabForTier(tier, initialTab);
  const requestedTab: DashboardViewId = selectedTab ?? modeStart;
  const fallbackTab: DashboardViewId = partnerView ? 'overview' : fallbackTabForTier(tier);
  /**
   * Партнёрские вкладки переключаются как обычные. Выбор пользователя живёт в
   * `selectedTab`, поэтому если он указывает на вкладку другого режима
   * (переключили вид), берём безопасный fallback, а не пустой экран.
   */
  const activeTab: DashboardViewId = tabs.some((tab) => tab.id === requestedTab)
    ? requestedTab
    : fallbackTab;

  /**
   * Описание вкладки в шапке. «Обзор» у каждого сегмента свой: SMB-текст
   * говорит про диалоги консьержа, и показывать его Mid/Enterprise-клиенту
   * значит объяснять продукт не тому покупателю.
   */
  const tabDescription =
    activeTab === 'overview'
      ? enterprise
        ? t.enterprise.overview.description
        : midmarket
          ? t.midmarket.overview.description
          : t.tabs.overview
      : t.tabs[activeTab];

  // Шапка партнёрского вида: «Обзор» — это превью продукта со своим
  // заголовком, остальные вкладки подписаны как разделы партнёрского кабинета,
  // иначе «Обзор» клиники объяснял бы не тот продукт, который сейчас на экране.
  const partnerOverview = partnerView && activeTab === 'overview';
  const pageTitle = partnerOverview ? t.partner.title : t.nav[activeTab];
  const pageDescription = partnerOverview ? t.partner.description : tabDescription;

  // Моки живут только в демо-аккаунте и только с явной плашкой: показывать
  // Dental House и «Анну Ковалёву» клиенту как его кабинет нельзя (P0-03).
  const demo = account?.email === DEMO_EMAIL;
  // У платного тарифа пробег не ограничен, поэтому «Осталось 0» — ложь:
  // считаем не остаток, а факт оплаты. Mid/Enterprise безлимитны по продукту.
  const paid = midmarket || enterprise || usage.plan !== 'free';

  /**
   * Переход по вкладке из кнопки внутри панели («Настройки виджета» и т.п.).
   * После смены фокус нельзя оставлять на кнопке в уже скрытой панели —
   * переносим его на саму панель, чтобы клавиатура продолжала путь с нового экрана.
   */
  function navigate(tab: DashboardViewId) {
    setSelectedTab(tab);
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
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;

    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setSelectedTab(nextTab.id);
    document.getElementById(`tab-${nextTab.id}`)?.focus();
  }

  // Тариф ещё не подтверждён: не рисуем ни SMB, ни Enterprise. Иначе первый
  // рендер по умолчанию уходил в SMB (`plan === 'free'`) и перерисовывался
  // после ответа сервера — та самая вспышка чужого интерфейса.
  if (!snapshot) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased lg:flex">
      {/* Сайдбар есть всегда, но набор вкладок разный: у партнёрского
          демо-вида он свой (обзор, клиенты, выплаты, настройки), у клиента —
          набор сегмента. Возврат к сегменту — через переключатель в шапке. */}
      <MobileNav
        activeTab={activeTab}
        tabs={tabs}
        onSelect={navigate}
        monogram={account?.clinicName}
      />
      <DesktopSidebar
        activeTab={activeTab}
        tabs={tabs}
        onSelect={navigate}
        onKeyDown={handleTabKeyDown}
        clinicName={account?.clinicName}
        domain={account?.domain}
        plan={accountPlan}
        showSetupWizard={tier === 'smb' && !partnerView}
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
                {pageTitle}
              </h1>
              <p className="mt-2 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">{pageDescription}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Переключатели стоят рядом с состоянием аккаунта, а не в меню:
                  это единственные контролы шапки, которыми пользуются повторно.
                  Язык и тема меняют вид на месте — адрес и сессия те же.
                  Переключатель вида (SMB / Mid / Enterprise / Партнёрство) тоже
                  меняет только разметку: он нужен для демо и работает в
                  продакшене. */}
              <LanguageToggle label={t.nav.languageLabel} />
              <ThemeToggle
                labelDark={t.nav.themeDark}
                labelLight={t.nav.themeLight}
                className="h-8 w-8 rounded-control"
              />
              <DevPlanToggle accountTier={accountTier} />
              {/* Счётчик диалогов относится к клиентскому аккаунту: в
                  партнёрском демо он показывал бы лимит не того продукта. */}
              {!partnerView && (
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
              )}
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
              знаний, позиция прокрутки и решённые HITL-заявки переживают
              переключение вкладок. Enterprise-панели монтируются только в
              enterprise-режиме — SMB-клиент их не получает. */}
          <div
            id="panel-overview"
            role="tabpanel"
            aria-labelledby="tab-overview"
            tabIndex={-1}
            hidden={activeTab !== 'overview'}
            className="outline-none"
          >
            {partnerView ? (
              <PartnerPreviewPanel />
            ) : enterprise ? (
              <EnterpriseOverviewPanel account={account} onNavigate={navigate} />
            ) : midmarket ? (
              <MidMarketOverviewPanel account={account} onNavigate={navigate} />
            ) : (
              <OverviewPanel
                onNavigate={navigate}
                apiKey={account?.apiKey ?? ''}
                account={account}
                usage={usage}
                demo={demo}
                onSaved={refresh}
              />
            )}
          </div>

          {/* Панели клиентского кабинета в партнёрском демо-виде не монтируются:
              они запрашивают данные клиентского аккаунта, а партнёрский
              кабинет — отдельный продукт со своей сессией. */}
          {!partnerView && enterprise && (
            <>
              <div
                id="panel-control-plane"
                role="tabpanel"
                aria-labelledby="tab-control-plane"
                tabIndex={-1}
                hidden={activeTab !== 'control-plane'}
                className="outline-none"
              >
                <ControlPlane account={account} />
              </div>
              <div
                id="panel-agents"
                role="tabpanel"
                aria-labelledby="tab-agents"
                tabIndex={-1}
                hidden={activeTab !== 'agents'}
                className="outline-none"
              >
                <EnterpriseAgentsPanel account={account} />
              </div>
              <div
                id="panel-projects"
                role="tabpanel"
                aria-labelledby="tab-projects"
                tabIndex={-1}
                hidden={activeTab !== 'projects'}
                className="outline-none"
              >
                <EnterpriseProjectsPanel />
              </div>
            </>
          )}

          {!partnerView && midmarket && (
            <>
              <div
                id="panel-approvals"
                role="tabpanel"
                aria-labelledby="tab-approvals"
                tabIndex={-1}
                hidden={activeTab !== 'approvals'}
                className="outline-none"
              >
                <MidMarketApprovalsPanel />
              </div>
              <div
                id="panel-agents"
                role="tabpanel"
                aria-labelledby="tab-agents"
                tabIndex={-1}
                hidden={activeTab !== 'agents'}
                className="outline-none"
              >
                <EnterpriseAgentsPanel account={account} />
              </div>
              {/* «Результаты» — клиническая вкладка: записи, заявки и спасённые
                  диалоги консьержа. HR-демо этот экран не про его продукт, и
                  вкладки в меню у него нет — панель не монтируем вовсе, чтобы
                  не запрашивать сводку ради скрытого экрана. */}
              {!scope.hiddenTabs.includes('outcomes') && (
                <div
                  id="panel-outcomes"
                  role="tabpanel"
                  aria-labelledby="tab-outcomes"
                  tabIndex={-1}
                  hidden={activeTab !== 'outcomes'}
                  className="outline-none"
                >
                  <MidMarketOutcomesPanel />
                </div>
              )}
            </>
          )}

          {/* База знаний нужна и SMB, и Mid: это тот же виджет, просто у
              Mid-клиента поверх него работает автоматизация. Диалоги, лиды и
              интеграции пока остаются в SMB-наборе — Mid видит их результаты
              на «Результатах», а не сырым списком. */}
          {!partnerView && (tier === 'smb' || midmarket) && (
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
          )}

          {/* SMB-панели. Набор не зависит от Mid/Enterprise-кода: лимиты и
              ключи работают как раньше. */}
          {!partnerView && tier === 'smb' && (
            <>
              <div
                id="panel-dialogs"
                role="tabpanel"
                aria-labelledby="tab-dialogs"
                tabIndex={-1}
                hidden={activeTab !== 'dialogs'}
                className="outline-none"
              >
                {/* Демо-аккаунт показывает моки с плашкой, реальный — свои данные
                    из /api/account/dialogs (P0-03). Пустое состояние — внутри панели. */}
                {demo ? <DialogsPanel onNavigate={navigate} /> : <RealDialogsPanel />}
              </div>
              <div
                id="panel-leads"
                role="tabpanel"
                aria-labelledby="tab-leads"
                tabIndex={-1}
                hidden={activeTab !== 'leads'}
                className="outline-none"
              >
                {demo ? <LeadsTable /> : <RealLeadsPanel />}
              </div>
              <div
                id="panel-integrations"
                role="tabpanel"
                aria-labelledby="tab-integrations"
                tabIndex={-1}
                hidden={activeTab !== 'integrations'}
                className="outline-none"
              >
                <IntegrationsPanel key={account?.id ?? 'pending'} account={account} onSaved={refresh} />
              </div>
            </>
          )}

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

          {/* Партнёрский демо-вид: «Мои клиенты» и «Выплаты» — пустые состояния.
              Настоящие данные живут в партнёрском кабинете за отдельной сессией,
              поэтому демо честно говорит «Скоро», а не рисует вымышленные суммы. */}
          {partnerView && (
            <>
              <div
                id="panel-my-clients"
                role="tabpanel"
                aria-labelledby="tab-my-clients"
                tabIndex={-1}
                hidden={activeTab !== 'my-clients'}
                className="outline-none"
              >
                <PartnerPlaceholderPanel title={t.partner.clientsTitle} text={t.partner.clientsText} />
              </div>
              <div
                id="panel-payouts"
                role="tabpanel"
                aria-labelledby="tab-payouts"
                tabIndex={-1}
                hidden={activeTab !== 'payouts'}
                className="outline-none"
              >
                <PartnerPlaceholderPanel title={t.partner.payoutsTitle} text={t.partner.payoutsText} />
              </div>
            </>
          )}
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

      {/* Мастер настройки открывается только кнопкой в меню («Мастер
          настройки») и только в SMB-режиме: это повторный просмотр, а не
          блокирующий онбординг. */}
      {showOnboarding && tier === 'smb' && !partnerView && (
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

/**
 * Скелетон кабинета на время, пока тариф не подтверждён.
 *
 * Рисует только нейтральные заглушки: ни SMB-, ни enterprise-панели не
 * монтируются, поэтому чужой интерфейс не мелькает перед своим.
 */
function DashboardSkeleton() {
  const { t } = useDashboardI18n();

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased lg:flex">
      <div
        aria-hidden="true"
        className="hidden w-[268px] shrink-0 border-r border-agentos-line bg-agentos-card lg:block"
      >
        <div className="h-[68px] border-b border-agentos-line" />
        <div className="space-y-1.5 px-3 py-5">
          {[0, 1, 2, 3, 4].map((item) => (
            <div key={item} className="h-9 animate-pulse rounded-control bg-agentos-soft" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-agentos-line">
          <div className="mx-auto w-full max-w-[1120px] px-5 pb-6 pt-6 sm:px-8 sm:pt-7">
            <div className="h-2.5 w-24 animate-pulse rounded bg-agentos-soft" />
            <div className="mt-3 h-7 w-56 animate-pulse rounded bg-agentos-soft" />
          </div>
        </div>
        <main className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-5 sm:px-8 lg:py-6">
          <p role="status" className="sr-only">
            {t.auth.loading}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-28 animate-pulse rounded-agentos border border-agentos-line bg-agentos-card"
              />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Пустое состояние раздела партнёрского демо-вида.
 *
 * Настоящие клиенты и выплаты живут в партнёрском кабинете за отдельной
 * сессией, поэтому демо честно говорит «Скоро», а не рисует вымышленные суммы
 * в клиентском аккаунте.
 */
function PartnerPlaceholderPanel({ title, text }: { title: string; text: string }) {
  const { t } = useDashboardI18n();

  return (
    <section className="rounded-agentos border border-agentos-line bg-agentos-card px-5 py-6 sm:px-8 sm:py-8">
      <span className="inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] font-medium text-agentos-muted">
        {t.partner.comingSoon}
      </span>
      <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.4px] text-agentos-ink">{title}</h2>
      <p className="mt-2 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">{text}</p>
    </section>
  );
}

function DesktopSidebar({
  activeTab,
  tabs,
  onSelect,
  onKeyDown,
  clinicName,
  domain,
  plan,
  showSetupWizard,
  onReplayOnboarding,
}: {
  activeTab: DashboardViewId;
  tabs: TabDefinition[];
  onSelect: (tab: DashboardViewId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  clinicName?: string;
  domain?: string;
  plan?: AccountPlan;
  showSetupWizard: boolean;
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
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-agentos-ink text-[11px] font-semibold text-white"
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
          {tabs.map((tab) => {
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
                <span className="flex-1">{t.nav[tab.id]}</span>
                {isActive && <span className="h-1 w-1 rounded-full bg-agentos-ink" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        {showSetupWizard && (
          <button
            type="button"
            onClick={onReplayOnboarding}
            className="mt-2 flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <BookOpen size={15} strokeWidth={1.7} aria-hidden="true" />
            {t.nav.setupWizard}
          </button>
        )}
      </nav>

      <div className="shrink-0 border-t border-agentos-line p-3">
        {/* История прогонов — отдельный маршрут, а не вкладка сегмента: она
            нужна любому клиенту Marketplace, независимо от тарифа кабинета. */}
        <Link
          href="/dashboard/history"
          className="flex items-center gap-2.5 rounded-control px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <History size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.nav.history}
        </Link>
        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2.5 rounded-control px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <LifeBuoy size={15} strokeWidth={1.7} aria-hidden="true" />
          {t.nav.support}
          <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" className="ml-auto text-agentos-subtle" />
        </a>
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-control px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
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
  tabs,
  onSelect,
  monogram,
}: {
  activeTab: DashboardViewId;
  tabs: TabDefinition[];
  onSelect: (tab: DashboardViewId) => void;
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
            полосе — рядом с монограммой аккаунта. Тема и имитация тарифа — в
            шапке ниже: там же, где они на десктопе, без второго экземпляра. */}
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/history"
            aria-label={t.nav.history}
            title={t.nav.history}
            className="inline-flex h-8 w-8 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <History size={16} strokeWidth={1.7} aria-hidden="true" />
          </Link>
          <LanguageToggle label={t.nav.languageLabel} />
          <span
            className="flex h-8 w-8 items-center justify-center rounded-control bg-agentos-ink text-[11px] font-semibold text-white"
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
        {tabs.map((tab) => {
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
                'inline-flex h-10 shrink-0 items-center gap-2 rounded-control px-3 text-[12px] font-medium transition-colors duration-200',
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
