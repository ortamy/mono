'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

import {
  resetAdminSettings,
  updateAdminSettings,
  useAdminSettings,
} from '@/lib/admin/settings';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Настройки» админки — личные переключатели одного администратора.
 *
 * Почему это не таблица и не API: настройки касаются только браузера
 * (Developer Mode, живой MRR, стартовая вкладка). Стор — `lib/admin/settings.ts`,
 * он же читает их в провайдере Developer Mode, поэтому переключатель здесь
 * гасит островок сразу, без перезагрузки.
 *
 * Композиция намеренно простая: три карточки с переключателями и сброс. Всё в
 * токенах, без эмодзи, подписи кнопок ≤ 2 слов.
 */

export interface SettingsPanelProps {
  /** Вкладки, среди которых можно выбрать стартовую (без самой «Настроек»). */
  tabs: Array<{ id: string; label: string }>;
}

function Switch({
  checked,
  onChange,
  label,
  onText,
  offText,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  onText: string;
  offText: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
        checked ? 'border-agentos-ink bg-agentos-ink' : 'border-agentos-line bg-agentos-soft',
      )}
    >
      <span
        className={cn(
          'h-5 w-5 rounded-full bg-agentos-card shadow-[0_1px_2px_rgba(10,10,10,0.2)] transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
        aria-hidden="true"
      />
      <span className="sr-only">{checked ? `${onText}: ${label}` : `${offText}: ${label}`}</span>
    </button>
  );
}

export default function SettingsPanel({ tabs }: SettingsPanelProps) {
  const { t } = useAdminI18n();
  const copy = t.settingsPanel;
  const settings = useAdminSettings();

  const [notice, setNotice] = useState('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function flashNotice(text: string) {
    setNotice(text);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setNotice('');
    }, 2000);
  }

  function handleReset() {
    resetAdminSettings();
    flashNotice(copy.reset.done);
  }

  return (
    <section className="space-y-4" aria-labelledby="admin-settings-heading">
      <header>
        <h2 id="admin-settings-heading" className="text-h3 font-semibold text-agentos-ink">
          {copy.heading}
        </h2>
        <p className="mt-1 max-w-[620px] text-small text-agentos-muted">{copy.subtitle}</p>
        <p role="status" aria-live="polite" className="mt-1 h-4 text-[11px] text-agentos-upText">
          {notice}
        </p>
      </header>

      <div className="divide-y divide-agentos-line rounded-agentos border border-agentos-line bg-agentos-card">
        <div className="flex items-start justify-between gap-4 p-3.5">
          <div className="min-w-0">
            <h3 className="text-[13px] font-medium text-agentos-ink">{copy.devMode.title}</h3>
            <p className="mt-0.5 text-caption text-agentos-muted">{copy.devMode.hint}</p>
          </div>
          <Switch
            checked={settings.devModeEnabled}
            onChange={(next) => {
              updateAdminSettings({ devModeEnabled: next });
              flashNotice(copy.saved);
            }}
            label={copy.devMode.title}
            onText={copy.devMode.on}
            offText={copy.devMode.off}
          />
        </div>

        <div className="flex items-start justify-between gap-4 p-3.5">
          <div className="min-w-0">
            <h3 className="text-[13px] font-medium text-agentos-ink">{copy.liveMrr.title}</h3>
            <p className="mt-0.5 text-caption text-agentos-muted">{copy.liveMrr.hint}</p>
          </div>
          <Switch
            checked={settings.liveMrr}
            onChange={(next) => {
              updateAdminSettings({ liveMrr: next });
              flashNotice(copy.saved);
            }}
            label={copy.liveMrr.title}
            onText={copy.devMode.on}
            offText={copy.devMode.off}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="min-w-0">
            <h3 className="text-[13px] font-medium text-agentos-ink">{copy.startTab.title}</h3>
            <p className="mt-0.5 text-caption text-agentos-muted">{copy.startTab.hint}</p>
          </div>
          <label className="sr-only" htmlFor="admin-settings-start-tab">
            {copy.startTab.title}
          </label>
          <select
            id="admin-settings-start-tab"
            value={settings.startTab}
            onChange={(event) => {
              updateAdminSettings({ startTab: event.target.value });
              flashNotice(copy.saved);
            }}
            className="h-8 rounded-control border border-agentos-line bg-agentos-bg px-2 text-[12px] text-agentos-ink outline-none transition-colors focus:border-agentos-ink"
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="min-w-0">
            <h3 className="text-[13px] font-medium text-agentos-ink">{copy.reset.title}</h3>
            <p className="mt-0.5 text-caption text-agentos-muted">{copy.reset.hint}</p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-down/40 bg-agentos-down/10 px-2.5 text-caption font-medium text-agentos-down transition-colors hover:bg-agentos-down/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            <RotateCcw size={13} strokeWidth={1.8} aria-hidden="true" />
            {copy.reset.button}
          </button>
        </div>
      </div>
    </section>
  );
}
