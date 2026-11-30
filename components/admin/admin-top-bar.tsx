'use client';

import Link from 'next/link';
import { ExternalLink, HelpCircle, LayoutDashboard, LogOut, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { LanguageToggle } from '@/components/i18n/language-toggle';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Компактная верхняя панель админки — один ряд высотой 44 px.
 *
 * Раньше шапка была страницей внутри страницы: надзаголовок, H1 и описание
 * вкладки съедали ~165 px и уводили «Пульс продукта» вниз. Здесь остались только
 * сигналы, которые действительно нужны на каждом экране: состояние хранилища,
 * уровень доступа, язык, переходы на главный сайт/клиентский кабинет, справка,
 * настройки и выход. Название раздела живёт в скрытом h1 для скринридеров, а не
 * в визуальном заголовке.
 *
 * Статус БД — точка, а не чип: цвет читается мгновенно, подпись уходит в
 * подсказку и sr-only текст. Файловое хранилище — нейтральная точка: это не
 * ошибка, но и не «синхронизировано».
 */
export function AdminTopBar({
  title,
  storageMode,
  loggingOut,
  onOpenDocs,
  onOpenSettings,
  onLogout,
}: {
  /** Название активного раздела — уходит в скрытый h1 страницы. */
  title: string;
  /** Режим хранилища из overview: null, пока данные не пришли. */
  storageMode: 'supabase' | 'file' | null;
  loggingOut: boolean;
  onOpenDocs: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}) {
  const { t } = useAdminI18n();
  const synced = storageMode === 'supabase';
  const iconButton = cn(
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted',
    'transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
    'disabled:opacity-60',
  );

  return (
    <header className="border-b border-agentos-line bg-agentos-bg">
      <div className="mx-auto flex h-11 w-full max-w-[1120px] items-center gap-2 px-4 sm:px-6">
        <h1 className="sr-only">{title}</h1>

        {/*
          Вторичные ссылки из подвала сайдбара: главный сайт и клиентский
          кабинет. Иконки без текста — на мобильном шапка не расползается.
        */}
        <Link
          href="/"
          aria-label={t.common.backToSite}
          title={t.common.backToSite}
          className={iconButton}
        >
          <ExternalLink size={15} strokeWidth={1.7} aria-hidden="true" />
        </Link>
        <Link
          href="/dashboard"
          aria-label={t.common.clientDashboard}
          title={t.common.clientDashboard}
          className={iconButton}
        >
          <LayoutDashboard size={15} strokeWidth={1.7} aria-hidden="true" />
        </Link>

        <Link
          href="/admin"
          className="hidden shrink-0 text-[15px] font-semibold tracking-tight transition-opacity duration-200 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg sm:inline lg:hidden"
        >
          mono.<span className="hidden text-agentos-muted sm:inline"> / admin</span>
        </Link>

        <div className="flex min-w-0 items-center gap-2">
          {storageMode && (
            <span
              className="inline-flex h-5 w-5 shrink-0 cursor-default items-center justify-center"
              title={synced ? t.shell.storageSupabaseTitle : t.shell.storageFileTitle}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  synced ? 'bg-agentos-up' : 'bg-agentos-faint',
                )}
                aria-hidden="true"
              />
              <span className="sr-only">
                {synced ? t.shell.storageSupabase : t.shell.storageFile}
              </span>
            </span>
          )}

          <span className="hidden min-w-0 items-center gap-1.5 text-[11px] text-agentos-subtle sm:inline-flex">
            <ShieldCheck
              size={12}
              strokeWidth={1.8}
              className="shrink-0 text-agentos-upText"
              aria-hidden="true"
            />
            <span className="truncate">{t.shell.access}</span>
          </span>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <LanguageToggle label={t.common.languageLabel} />
          <button
            type="button"
            id="admin-tab-docs"
            onClick={onOpenDocs}
            aria-label={t.shell.tabs.docs.title}
            title={t.shell.tabs.docs.title}
            className={iconButton}
          >
            <HelpCircle size={15} strokeWidth={1.7} aria-hidden="true" />
          </button>
          <button
            type="button"
            id="admin-tab-settings"
            onClick={onOpenSettings}
            aria-label={t.shell.tabs.settings.label}
            title={t.shell.tabs.settings.title}
            className={iconButton}
          >
            <SettingsIcon size={15} strokeWidth={1.7} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            aria-label={t.shell.logoutAria}
            title={t.shell.logoutTitle}
            className={iconButton}
          >
            {loggingOut ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" />
            ) : (
              <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
