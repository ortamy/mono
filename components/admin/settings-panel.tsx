'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Copy, Lock, RotateCcw, Search, X } from 'lucide-react';

import {
  ADMIN_SETTINGS_DEFAULTS,
  getAdminSettings,
  resetAdminSettings,
  updateAdminSettings,
  useAdminSettings,
  type AdminSettings,
} from '@/lib/admin/settings';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Настройки» админки — личные настройки одного администратора.
 *
 * Почему это не таблица и не API: настройки касаются только браузера
 * (Developer Mode, живой MRR, стартовая вкладка, скрытые разделы). Стор —
 * `lib/admin/settings.ts`, он же читает их в провайдере Developer Mode,
 * поэтому переключатель здесь гасит островок сразу, без перезагрузки.
 *
 * Формат — Linear / VS Code: заголовок в одну строку (~15 px) с живым статусом
 * сохранения справа, ниже — поиск и группы плотных строк. Подпись строки
 * (13 px) и короткая подсказка (11 px) стоят в одну линию на планшете и
 * десктопе; на 375 px подсказка скрывается, чтобы подпись не обрезалась.
 * Контрол прижат вправо.
 *
 * Прозрачность важнее количества: у каждой группы подписан scope (этот
 * браузер / система), у изменённой строки — бейдж «Изменено» и возврат к
 * заводскому значению, сохранение показывает время и даёт «Отменить».
 */

export interface SettingsPanelProps {
  /** Все вкладки админки: из них выбирается стартовая и скрываются лишние. */
  tabs: Array<{ id: string; label: string }>;
  /** Режим хранилища из overview: null, пока данные не пришли. */
  storageMode: 'supabase' | 'file' | null;
}

/** Сколько держать «Отменить» после изменения. */
const UNDO_WINDOW_MS = 10_000;

/** Общий вид вторичного контрола строки (select и кнопки). */
const CONTROL_CLASS =
  'h-8 shrink-0 rounded-control border border-agentos-line bg-agentos-bg text-[12px] text-agentos-ink transition-colors hover:border-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50';

interface Notice {
  text: string;
  tone: 'ok' | 'error';
  /** Снимок до изменения; null — отменять нечего. */
  undo: AdminSettings | null;
}

/**
 * Копирование в буфер.
 *
 * `navigator.clipboard` доступен только в secure context (https или localhost).
 * На http-стендах он молча отсутствует, поэтому второй путь — временный
 * textarea + `execCommand('copy')`: старый способ, но единственный, который
 * работает без HTTPS.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Падение Clipboard API — пробуем fallback ниже.
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

function formatTime(lang: string): string {
  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
}

/** Плотная строка списка: подпись, подсказка и контрол справа. */
function SettingRow({
  title,
  hint,
  hintId,
  changed = false,
  changedLabel,
  restoreLabel,
  onRestore,
  children,
}: {
  title: string;
  hint: string;
  hintId: string;
  changed?: boolean;
  changedLabel?: string;
  restoreLabel?: string;
  onRestore?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="min-w-0 truncate text-[13px] font-medium leading-tight text-agentos-ink">
            {title}
          </h3>
          {changed && changedLabel ? (
            <span className="shrink-0 rounded-full border border-agentos-line px-1.5 py-0.5 text-[11px] leading-none text-agentos-subtle">
              {changedLabel}
            </span>
          ) : null}
        </div>
        <p
          id={hintId}
          className="mt-0.5 hidden truncate text-[11px] leading-tight text-agentos-subtle sm:block"
        >
          {hint}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {changed && onRestore && restoreLabel ? (
          <button
            type="button"
            onClick={onRestore}
            aria-label={restoreLabel}
            title={restoreLabel}
            className="inline-flex h-7 w-7 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
        {children}
      </div>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
  stateText,
  describedBy,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  stateText: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-agentos-ink bg-agentos-ink hover:border-agentos-graphite hover:bg-agentos-graphite'
          : 'border-agentos-line bg-agentos-soft hover:border-agentos-muted',
      )}
    >
      {/*
        Тень ползунка раньше была полупрозрачным литералом. В плотном HUD её
        заменяет волосяная линия токеном: читается на светлом и тёмном ползунке
        и не нарушает правило «цвет — только из токенов».
      */}
      <span
        className={cn(
          'h-5 w-5 rounded-full border border-agentos-line bg-agentos-card transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
        aria-hidden="true"
      />
      <span className="sr-only">{stateText}</span>
    </button>
  );
}

function GroupCard({
  id,
  title,
  scope,
  action,
  children,
}: {
  id: string;
  title: string;
  scope: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <header className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-agentos-line px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 id={id} className="min-w-0 truncate text-[12px] font-medium text-agentos-ink">
            {title}
          </h3>
          <span className="shrink-0 rounded-full border border-agentos-line px-2 py-0.5 text-[11px] leading-none text-agentos-subtle">
            {scope}
          </span>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export default function SettingsPanel({ tabs, storageMode }: SettingsPanelProps) {
  const { t, lang } = useAdminI18n();
  const copy = t.settingsPanel;
  const settings = useAdminSettings();

  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const cancelResetRef = useRef<HTMLButtonElement>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      event.preventDefault();
      searchRef.current?.focus();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!confirmReset) return;
    cancelResetRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setConfirmReset(false);
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmReset]);

  const hiddenSet = useMemo(() => new Set(settings.hiddenTabs), [settings.hiddenTabs]);
  const visibleTabs = useMemo(
    () => tabs.filter((tab) => tab.id === 'overview' || !hiddenSet.has(tab.id)),
    [tabs, hiddenSet],
  );
  const hiddenCount = useMemo(
    () => tabs.filter((tab) => hiddenSet.has(tab.id)).length,
    [tabs, hiddenSet],
  );

  const startTabValue =
    settings.startTab === 'last' || visibleTabs.some((tab) => tab.id === settings.startTab)
      ? settings.startTab
      : 'overview';

  const devModeChanged = settings.devModeEnabled !== ADMIN_SETTINGS_DEFAULTS.devModeEnabled;
  const liveMrrChanged = settings.liveMrr !== ADMIN_SETTINGS_DEFAULTS.liveMrr;
  const startTabChanged = settings.startTab !== ADMIN_SETTINGS_DEFAULTS.startTab;
  const sectionsChanged = hiddenCount > 0;

  function notify(text: string, tone: Notice['tone'], undo: AdminSettings | null) {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = null;

    setNotice({ text, tone, undo });

    if (undo) {
      undoTimerRef.current = window.setTimeout(() => {
        undoTimerRef.current = null;
        setNotice((prev) => (prev ? { ...prev, undo: null } : prev));
      }, UNDO_WINDOW_MS);
    }
  }

  function apply(patch: Partial<AdminSettings>) {
    const previous = getAdminSettings();
    const persisted = updateAdminSettings(patch);

    notify(
      persisted ? copy.saved(formatTime(lang)) : copy.saveError,
      persisted ? 'ok' : 'error',
      persisted ? previous : null,
    );
  }

  function handleUndo() {
    const previous = notice?.undo;
    if (!previous) return;

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }

    const persisted = updateAdminSettings(previous);
    setNotice({
      text: persisted ? copy.undone : copy.saveError,
      tone: persisted ? 'ok' : 'error',
      undo: null,
    });
  }

  function handleReset() {
    const previous = getAdminSettings();
    const persisted = resetAdminSettings();
    setConfirmReset(false);

    notify(
      persisted ? copy.reset.done : copy.saveError,
      persisted ? 'ok' : 'error',
      persisted ? previous : null,
    );
  }

  function toggleSection(id: string, visible: boolean) {
    const nextHidden = visible
      ? settings.hiddenTabs.filter((item) => item !== id)
      : [...settings.hiddenTabs, id];

    const patch: Partial<AdminSettings> = { hiddenTabs: nextHidden };
    // Скрыли вкладку, которая открывается при входе, — стартовая больше не
    // существует. Возвращаем «Обзор», а не оставляем мёртвое значение.
    if (!visible && settings.startTab === id) patch.startTab = ADMIN_SETTINGS_DEFAULTS.startTab;
    // И последняя открытая: иначе startTab = 'last' однажды откроет скрытый
    // раздел и молча упадёт на «Обзор».
    if (!visible && settings.lastTab === id) patch.lastTab = ADMIN_SETTINGS_DEFAULTS.lastTab;

    apply(patch);
  }

  async function handleCopyDiagnostics() {
    const payload = {
      app: 'mono.admin',
      generatedAt: new Date().toISOString(),
      url: typeof window !== 'undefined' ? window.location.href : '',
      language: lang,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      storageMode,
      settings,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    };

    const copied = await copyText(JSON.stringify(payload, null, 2));
    notify(copied ? copy.state.copied : copy.state.copyFailed, copied ? 'ok' : 'error', null);
  }

  const normalized = query.trim().toLowerCase();
  const matches = (text: string) => normalized.length === 0 || text.toLowerCase().includes(normalized);

  const uiGroupMatch = matches(copy.groups.ui);
  const showDevMode = uiGroupMatch || matches(`${copy.devMode.title} ${copy.devMode.hint}`);
  const showLiveMrr = uiGroupMatch || matches(`${copy.liveMrr.title} ${copy.liveMrr.hint}`);
  const showStartTab = uiGroupMatch || matches(`${copy.startTab.title} ${copy.startTab.hint}`);
  const showInterface = showDevMode || showLiveMrr || showStartTab;

  const navTabs = matches(copy.groups.sections)
    ? tabs
    : tabs.filter((tab) => matches(tab.label));

  const stateGroupMatch = matches(copy.groups.state);
  const showStorage =
    stateGroupMatch || matches(`${copy.state.storageTitle} ${copy.state.storageHint}`);
  const showDiagnostics =
    stateGroupMatch || matches(`${copy.state.diagnosticsTitle} ${copy.state.diagnosticsHint}`);
  const showState = showStorage || showDiagnostics;

  const showReset = matches(`${copy.groups.reset} ${copy.reset.title} ${copy.reset.hint}`);

  const nothingFound =
    !showInterface && navTabs.length === 0 && !showState && !showReset;

  const storageLabel =
    storageMode === 'supabase'
      ? copy.state.storageSupabase
      : storageMode === 'file'
        ? copy.state.storageFile
        : copy.state.storageUnknown;

  return (
    <section className="space-y-3" aria-labelledby="admin-settings-heading">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2
            id="admin-settings-heading"
            className="text-[15px] font-semibold leading-tight text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-0.5 text-[11px] leading-tight text-agentos-subtle">{copy.subtitle}</p>
        </div>
        <div className="flex min-h-4 min-w-0 items-center gap-2">
          {notice ? (
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className={cn(
                'max-w-[280px] truncate text-[11px] leading-tight',
                notice.tone === 'error'
                  ? 'text-[var(--mono-down-text)]'
                  : 'text-agentos-upText',
              )}
            >
              {notice.text}
            </p>
          ) : null}
          {notice?.undo ? (
            <button
              type="button"
              onClick={handleUndo}
              className="shrink-0 whitespace-nowrap rounded-control px-1.5 py-0.5 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {copy.undo}
            </button>
          ) : null}
        </div>
      </header>

      <div className="relative">
        <Search
          size={16}
          strokeWidth={1.8}
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-subtle"
        />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              setQuery('');
            }
          }}
          aria-label={copy.search.label}
          placeholder={copy.search.placeholder}
          className="h-9 w-full rounded-control border border-agentos-line bg-agentos-card pl-9 pr-9 text-[12px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink focus-visible:ring-2 focus-visible:ring-agentos-ink/20 [&::-webkit-search-cancel-button]:hidden"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
            aria-label={copy.search.clear}
            title={copy.search.clear}
            className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {nothingFound ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-agentos-ink">{copy.search.empty}</p>
          <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
            {copy.search.emptyHint}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
            className={cn(
              CONTROL_CLASS,
              'mt-3 inline-flex items-center whitespace-nowrap px-3 font-medium',
            )}
          >
            {copy.search.clear}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {showInterface ? (
            <GroupCard
              id="admin-settings-ui-heading"
              title={copy.groups.ui}
              scope={copy.scope.browser}
            >
              <div className="divide-y divide-agentos-line">
                {showDevMode ? (
                  <SettingRow
                    title={copy.devMode.title}
                    hint={copy.devMode.hint}
                    hintId="admin-settings-devmode-hint"
                    changed={devModeChanged}
                    changedLabel={copy.defaults.changed}
                    restoreLabel={copy.defaults.restoreAria(copy.devMode.title)}
                    onRestore={() =>
                      apply({ devModeEnabled: ADMIN_SETTINGS_DEFAULTS.devModeEnabled })
                    }
                  >
                    <Switch
                      checked={settings.devModeEnabled}
                      onChange={(next) => apply({ devModeEnabled: next })}
                      label={copy.devMode.title}
                      stateText={`${settings.devModeEnabled ? copy.devMode.on : copy.devMode.off}: ${copy.devMode.title}`}
                      describedBy="admin-settings-devmode-hint"
                    />
                  </SettingRow>
                ) : null}

                {showLiveMrr ? (
                  <SettingRow
                    title={copy.liveMrr.title}
                    hint={settings.devModeEnabled ? copy.liveMrr.hint : copy.liveMrr.disabled}
                    hintId="admin-settings-mrr-hint"
                    changed={liveMrrChanged}
                    changedLabel={copy.defaults.changed}
                    restoreLabel={copy.defaults.restoreAria(copy.liveMrr.title)}
                    onRestore={() => apply({ liveMrr: ADMIN_SETTINGS_DEFAULTS.liveMrr })}
                  >
                    <Switch
                      checked={settings.liveMrr}
                      onChange={(next) => apply({ liveMrr: next })}
                      label={copy.liveMrr.title}
                      stateText={`${settings.liveMrr ? copy.devMode.on : copy.devMode.off}: ${copy.liveMrr.title}`}
                      describedBy="admin-settings-mrr-hint"
                      disabled={!settings.devModeEnabled}
                    />
                  </SettingRow>
                ) : null}

                {showStartTab ? (
                  <SettingRow
                    title={copy.startTab.title}
                    hint={copy.startTab.hint}
                    hintId="admin-settings-starttab-hint"
                    changed={startTabChanged}
                    changedLabel={copy.defaults.changed}
                    restoreLabel={copy.defaults.restoreAria(copy.startTab.title)}
                    onRestore={() => apply({ startTab: ADMIN_SETTINGS_DEFAULTS.startTab })}
                  >
                    <label className="sr-only" htmlFor="admin-settings-start-tab">
                      {copy.startTab.title}
                    </label>
                    <select
                      id="admin-settings-start-tab"
                      value={startTabValue}
                      onChange={(event) => apply({ startTab: event.target.value })}
                      aria-describedby="admin-settings-starttab-hint"
                      className={cn(CONTROL_CLASS, 'max-w-[180px] px-2')}
                    >
                      <option value="last">{copy.startTab.last}</option>
                      {visibleTabs.map((tab) => (
                        <option key={tab.id} value={tab.id}>
                          {tab.label}
                        </option>
                      ))}
                    </select>
                  </SettingRow>
                ) : null}
              </div>
            </GroupCard>
          ) : null}

          {navTabs.length > 0 ? (
            <GroupCard
              id="admin-settings-sections-heading"
              title={copy.groups.sections}
              scope={copy.scope.browser}
              action={
                sectionsChanged ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] leading-none text-agentos-subtle">
                      {copy.sections.hiddenCount(hiddenCount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => apply({ hiddenTabs: [] })}
                      className="shrink-0 whitespace-nowrap rounded-control px-1.5 py-0.5 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      {copy.sections.restore}
                    </button>
                  </div>
                ) : null
              }
            >
              <p
                id="admin-settings-sections-hint"
                className="px-4 pt-2 text-[11px] leading-[1.5] text-agentos-subtle"
              >
                {copy.sections.hint}
              </p>
              <div className="grid grid-cols-1 gap-1.5 p-2.5 sm:grid-cols-2">
                {navTabs.map((tab) => {
                  const visible = !hiddenSet.has(tab.id);
                  // «Обзор» не скрывается: без него меню может остаться пустым.
                  const locked = tab.id === 'overview';

                  return (
                    <div
                      key={tab.id}
                      className={cn(
                        'flex min-h-9 items-center justify-between gap-2 rounded-control border px-2.5 py-1 transition-colors',
                        visible
                          ? 'border-agentos-line bg-agentos-bg'
                          : 'border-dashed border-agentos-line bg-agentos-card',
                        !locked && 'hover:border-agentos-muted',
                      )}
                    >
                      <span
                        className={cn(
                          'min-w-0 truncate text-[12px]',
                          visible ? 'text-agentos-ink' : 'text-agentos-subtle',
                        )}
                      >
                        {tab.label}
                      </span>
                      {locked ? (
                        <span
                          title={copy.sections.alwaysVisible}
                          className="inline-flex h-6 w-11 shrink-0 items-center justify-center text-agentos-subtle"
                        >
                          <Lock size={16} strokeWidth={1.8} aria-hidden="true" />
                          <span className="sr-only">{copy.sections.alwaysVisible}</span>
                        </span>
                      ) : (
                        <Switch
                          checked={visible}
                          onChange={(next) => toggleSection(tab.id, next)}
                          label={copy.sections.toggle(tab.label)}
                          stateText={`${visible ? copy.devMode.on : copy.devMode.off}: ${tab.label}`}
                          describedBy="admin-settings-sections-hint"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </GroupCard>
          ) : null}

          {showState ? (
            <GroupCard
              id="admin-settings-state-heading"
              title={copy.groups.state}
              scope={copy.scope.system}
            >
              <div className="divide-y divide-agentos-line">
                {showStorage ? (
                  <SettingRow
                    title={copy.state.storageTitle}
                    hint={copy.state.storageHint}
                    hintId="admin-settings-storage-hint"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-agentos-ink">
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          storageMode === 'supabase' ? 'bg-agentos-up' : 'bg-agentos-faint',
                        )}
                        aria-hidden="true"
                      />
                      {storageLabel}
                    </span>
                  </SettingRow>
                ) : null}

                {showDiagnostics ? (
                  <SettingRow
                    title={copy.state.diagnosticsTitle}
                    hint={copy.state.diagnosticsHint}
                    hintId="admin-settings-diagnostics-hint"
                  >
                    <button
                      type="button"
                      onClick={() => void handleCopyDiagnostics()}
                      className={cn(
                        CONTROL_CLASS,
                        'inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 font-medium',
                      )}
                    >
                      <Copy size={16} strokeWidth={1.8} aria-hidden="true" />
                      {copy.state.copy}
                    </button>
                  </SettingRow>
                ) : null}
              </div>
            </GroupCard>
          ) : null}

          {showReset ? (
            <GroupCard
              id="admin-settings-reset-heading"
              title={copy.groups.reset}
              scope={copy.scope.browser}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <p className="min-w-0 text-[11px] leading-[1.5] text-agentos-subtle">
                  {copy.reset.hint}
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className={cn(
                    CONTROL_CLASS,
                    'inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 font-medium',
                  )}
                >
                  <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
                  {copy.reset.button}
                </button>
              </div>

              {confirmReset ? (
                <div
                  role="group"
                  aria-labelledby="admin-settings-reset-confirm"
                  aria-describedby="admin-settings-reset-confirm-hint"
                  className="border-t border-agentos-line bg-agentos-downSoft px-4 py-3"
                >
                  <p
                    id="admin-settings-reset-confirm"
                    className="text-[12px] font-medium text-agentos-ink"
                  >
                    {copy.reset.confirmTitle}
                  </p>
                  <p
                    id="admin-settings-reset-confirm-hint"
                    className="mt-1 text-[11px] leading-[1.5] text-agentos-muted"
                  >
                    {copy.reset.confirmHint}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      ref={cancelResetRef}
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className={cn(CONTROL_CLASS, 'whitespace-nowrap px-3')}
                    >
                      {copy.reset.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-downLine bg-agentos-down/10 px-3 text-[12px] font-medium text-[var(--mono-down-text)] transition-colors hover:bg-agentos-down/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
                    >
                      {copy.reset.confirm}
                    </button>
                  </div>
                </div>
              ) : null}
            </GroupCard>
          ) : null}
        </div>
      )}
    </section>
  );
}
