'use client';

import { useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  Settings,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { CLIENT, type DashboardTabId } from '@/lib/dashboard-mock';
import LocaleSwitch from '@/components/navigation/locale-switch';
import { cn } from '@/lib/utils';
import { DialogsPanel } from './dialogs-panel';
import { KnowledgePanel } from './knowledge-panel';
import { LeadsTable } from './leads-table';
import { OverviewPanel } from './overview-panel';
import { SettingsPanel } from './settings-panel';

interface TabDefinition {
  id: DashboardTabId;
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
    description: 'Сводка по AI-консьержу: сколько диалогов он провёл и сколько заявок собрал за месяц.',
  },
  {
    id: 'knowledge',
    label: 'База знаний',
    icon: BookOpen,
    title: 'База знаний',
    description: 'Текст, на который опирается агент. Обновите прайс и правила — ответы изменятся после сохранения.',
  },
  {
    id: 'dialogs',
    label: 'Диалоги',
    icon: MessageSquare,
    title: 'Диалоги',
    description: 'Последние сообщения из виджета на сайте — от клиентов и от агента.',
  },
  {
    id: 'leads',
    label: 'Лиды',
    icon: Users,
    title: 'Лиды',
    description: 'Заявки из виджета: имя, телефон и статус — от первого контакта до записи.',
  },
  {
    id: 'settings',
    label: 'Настройки',
    icon: Settings,
    title: 'Настройки',
    description: 'Реквизиты аккаунта, API-ключ и параметры виджета.',
  },
];

const SUPPORT_URL = 'https://t.me/ortamy';

export default function DashboardShell() {
  const [activeTab, setActiveTab] = useState<DashboardTabId>('overview');
  /**
   * API-ключ живёт здесь, а не в «Настройках»: новый ключ сразу должен попасть
   * в скрипт установки на вкладке «Обзор», иначе кабинет показывал бы два
   * разных ключа. В демо-режиме состояние не переживает перезагрузку.
   */
  const [apiKey, setApiKey] = useState<string>(CLIENT.apiKey);
  const active = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];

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
      <MobileNav activeTab={activeTab} onSelect={setActiveTab} />
      <DesktopSidebar activeTab={activeTab} onSelect={setActiveTab} onKeyDown={handleTabKeyDown} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-end justify-between gap-4 px-5 pb-7 pt-7 sm:px-8 sm:pt-9">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">Кабинет клиента</p>
              <h1 className="mt-2 text-[26px] font-semibold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                {active.title}
              </h1>
              <p className="mt-2 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">{active.description}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-faint" aria-hidden="true" />
              Демо-данные
            </span>
          </div>
        </header>

        {/* Честная плашка: пока кабинета с реальной базой нет, все цифры здесь
            вымышлены. Показывать их без подписи — значит подорвать доверие ровно
            в тот момент, когда мы продаём прозрачность. */}
        <div className="border-b border-agentos-line bg-agentos-card/60">
          <div className="mx-auto w-full max-w-[1120px] px-5 py-3 sm:px-8">
            <p className="text-[12px] leading-[1.6] text-agentos-muted">
              <span className="font-medium text-agentos-ink">Это демо-режим.</span> Диалоги, лиды
              и цифры на этой странице — пример, а не ваша статистика. Подключите бота к своему
              сайту, и здесь появятся реальные диалоги и заявки.
            </p>
          </div>
        </div>

        <main id="main-content" className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-6 sm:px-8 lg:py-8">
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
            <OverviewPanel onNavigate={navigate} apiKey={apiKey} />
          </div>
          <div
            id="panel-knowledge"
            role="tabpanel"
            aria-labelledby="tab-knowledge"
            tabIndex={-1}
            hidden={activeTab !== 'knowledge'}
            className="outline-none"
          >
            <KnowledgePanel />
          </div>
          <div
            id="panel-dialogs"
            role="tabpanel"
            aria-labelledby="tab-dialogs"
            tabIndex={-1}
            hidden={activeTab !== 'dialogs'}
            className="outline-none"
          >
            <DialogsPanel onNavigate={navigate} />
          </div>
          <div
            id="panel-leads"
            role="tabpanel"
            aria-labelledby="tab-leads"
            tabIndex={-1}
            hidden={activeTab !== 'leads'}
            className="outline-none"
          >
            <LeadsTable />
          </div>
          <div
            id="panel-settings"
            role="tabpanel"
            aria-labelledby="tab-settings"
            tabIndex={-1}
            hidden={activeTab !== 'settings'}
            className="outline-none"
          >
            <SettingsPanel apiKey={apiKey} onApiKeyChange={setApiKey} />
          </div>
        </main>

        <footer className="border-t border-agentos-line">
          <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-2 px-5 py-5 text-[11px] text-agentos-faint sm:px-8">
            <span>mono. · кабинет клиента · демо-данные</span>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              Поддержка ↗
            </a>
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
}: {
  activeTab: DashboardTabId;
  onSelect: (tab: DashboardTabId) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <aside
      aria-label="Кабинет клиента"
      className="sticky top-0 hidden h-dvh w-[268px] shrink-0 flex-col border-r border-agentos-line bg-agentos-card lg:flex"
    >
      <div className="flex h-[68px] shrink-0 items-center border-b border-agentos-line px-5">
        <Link
          href="/"
          className="text-[17px] font-semibold tracking-[-0.6px] transition-opacity duration-200 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-card"
        >
          mono.<span className="text-agentos-muted"> / кабинет</span>
        </Link>
      </div>

      <div className="shrink-0 border-b border-agentos-line px-4 py-4">
        <div className="flex items-center gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-agentos-ink text-[11px] font-semibold text-white"
            aria-hidden="true"
          >
            {CLIENT.monogram}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium leading-tight text-agentos-ink">
              {CLIENT.name}
            </span>
            <span className="mt-0.5 block truncate text-[11px] leading-tight text-agentos-faint">{CLIENT.domain}</span>
          </span>
        </div>
      </div>

      {/* flex-col/gap-0/w-full здесь обязательны: глобальное правило `nav` в globals.css
          задаёт display:flex и gap:32px, из-за чего подпись «Кабинет» и список ссылок
          вставали в строку, а не друг под другом. */}
      <nav className="flex flex-1 flex-col gap-0 overflow-y-auto px-3 py-5">
        <p className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-faint">Кабинет</p>
        <div
          role="tablist"
          aria-label="Разделы кабинета"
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
                    isActive ? 'text-agentos-ink' : 'text-agentos-faint group-hover:text-agentos-ink',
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
        <div className="mb-2 flex items-center justify-between gap-2 px-3">
          <span className="text-[10px] uppercase tracking-[0.1em] text-agentos-faint">Язык</span>
          <LocaleSwitch tone="light" size="sm" label="Язык сайта" className="inline-flex" />
        </div>
        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <LifeBuoy size={15} strokeWidth={1.7} aria-hidden="true" />
          Поддержка
          <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" className="ml-auto text-agentos-faint" />
        </a>
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[12px] text-agentos-muted transition-colors duration-200 hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <ArrowLeft size={15} strokeWidth={1.7} aria-hidden="true" />
          На сайт
        </Link>
        <p className="px-3 pt-3 text-[10px] text-agentos-faint">© 2026 mono. · демо</p>
      </div>
    </aside>
  );
}

function MobileNav({
  activeTab,
  onSelect,
}: {
  activeTab: DashboardTabId;
  onSelect: (tab: DashboardTabId) => void;
}) {
  return (
    <div className="sticky top-0 z-30 border-b border-agentos-line bg-agentos-bg/90 backdrop-blur lg:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link
          href="/"
          className="text-[16px] font-semibold tracking-[-0.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          mono.<span className="text-agentos-muted"> / кабинет</span>
        </Link>
        <div className="flex items-center gap-2">
          <LocaleSwitch tone="light" size="sm" label="Язык сайта" className="inline-flex" />
          <span
            className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-agentos-ink text-[11px] font-semibold text-white"
            aria-hidden="true"
          >
            {CLIENT.monogram}
          </span>
        </div>
      </div>
      <nav aria-label="Разделы кабинета — мобильные" className="flex gap-1 overflow-x-auto px-3 pb-2.5">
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
                'inline-flex shrink-0 items-center gap-2 rounded-[6px] px-3 py-1.5 text-[12px] font-medium transition-colors duration-200',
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
