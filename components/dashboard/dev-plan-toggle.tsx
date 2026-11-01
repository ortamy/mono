'use client';

import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import type { DashboardTier } from '@/lib/accounts/types';
import { useDashboardI18n } from './i18n';

/**
 * Переключатель вида кабинета — для демонстрации всех трёх сегментов.
 *
 * Зачем: сегмент кабинета (SMB / Mid-Market / Enterprise) ставит администратор,
 * а `PATCH /api/account/me` его намеренно не принимает — это привилегированное
 * поле. Чтобы видеть все ветки на одном аккаунте, здесь живёт **имитация**:
 * она не трогает аккаунт, не уходит на сервер и не влияет на лимиты, ключи и
 * базу знаний. Меняется только то, какой набор вкладок рисует кабинет.
 *
 * Компонент доступен и в продакшене: им пользуются на демо, чтобы показать
 * ветки кабинета без отдельного аккаунта. Выбор хранится в `localStorage`
 * этого браузера, поэтому демо переживает перезагрузку.
 *
 * Старое значение `free` в localStorage читается как `smb`: хранилище не
 * сбрасывается, а прежний выбор продолжает работать.
 */

const STORAGE_KEY = 'mono.dashboard.sim-plan.v1';
const EVENT = 'mono:dashboard-sim-plan';

/** Что можно имитировать. Значения совпадают с `DashboardTier`. */
export type SimulatedTier = DashboardTier;

/** Значение селекта «вернуть сегмент аккаунта» — не сегмент, поэтому отдельно. */
const ACCOUNT_OPTION = 'account';

function readTier(): SimulatedTier | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    // `free` — историческое значение: раньше имитация была тарифом, а не
    // сегментом. Читаем его как SMB, чтобы не сбрасывать выбор пользователя.
    if (value === 'free' || value === 'smb') return 'smb';
    if (value === 'mid' || value === 'mid-market') return 'mid';
    if (value === 'enterprise') return 'enterprise';
    return null;
  } catch {
    // Приватный режим: имитация просто не сохранится — кабинет продолжит
    // показывать сегмент аккаунта, а не упадёт на чтении localStorage.
    return null;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/**
 * `null` — имитации нет, сегмент определяет аккаунт. Сервер и гидратация
 * тоже получают `null`: localStorage на сервере нет, и иначе разметка
 * селекта разошлась бы с клиентом.
 */
export function useSimulatedPlan(): SimulatedTier | null {
  return useSyncExternalStore(subscribe, readTier, () => null);
}

function writeTier(tier: SimulatedTier | null): void {
  try {
    if (tier) window.localStorage.setItem(STORAGE_KEY, tier);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // см. readTier
  }

  // storage-событие не приходит в тот же документ, поэтому будим подписчиков
  // сами — иначе селект обновится, а кабинет останется в прежнем режиме.
  window.dispatchEvent(new Event(EVENT));
}

export default function DevPlanToggle({ accountTier }: { accountTier: DashboardTier }) {
  const { t } = useDashboardI18n();
  const simulated = useSimulatedPlan();

  // Если имитации нет, селект показывает реальный сегмент аккаунта — врать
  // «SMB» аккаунту с купленной автоматизацией нельзя даже в демо-режиме.
  const value = simulated ?? ACCOUNT_OPTION;
  const onChange = (next: string) => {
    writeTier(next === 'smb' || next === 'mid' || next === 'enterprise' ? next : null);
  };

  return (
    <label
      title={t.header.simPlanLabel}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-agentos-line bg-agentos-card pl-2.5 pr-1',
        'text-[11px] text-agentos-muted',
      )}
    >
      <span aria-hidden="true" className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
        {t.header.simPlanLabel}
      </span>
      <select
        aria-label={t.header.simPlanLabel}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          'h-6 rounded-full bg-transparent px-1 text-[11px] font-medium text-agentos-ink',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
        )}
      >
        <option value={ACCOUNT_OPTION}>{t.header.simPlanAccount}</option>
        <option value="smb">{t.header.simPlanSmb}</option>
        <option value="mid">{t.header.simPlanMid}</option>
        <option value="enterprise">{t.header.simPlanEnterprise}</option>
      </select>
      {/* Реальный сегмент держим в доступном описании: иначе непонятно, что
          «Enterprise» — имитация, а аккаунт на самом деле SMB. */}
      <span className="sr-only">{t.nav.plan(accountTier)}</span>
    </label>
  );
}
