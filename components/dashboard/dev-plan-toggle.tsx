'use client';

import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import type { AccountPlan } from '@/lib/accounts/types';
import { useDashboardI18n } from './i18n';

/**
 * Переключатель вида кабинета — для демонстрации обоих тарифов.
 *
 * Зачем: enterprise-режим кабинета нельзя включить через интерфейс (тариф
 * ставит админ, а `PATCH /api/account/me` его намеренно не принимает — это
 * привилегированное поле). Чтобы видеть оба вида на одном аккаунте, здесь
 * живёт **имитация** тарифа: она не трогает аккаунт, не уходит на сервер и не
 * влияет на лимиты, ключи и базу знаний. Меняется только то, какой набор
 * вкладок рисует кабинет.
 *
 * Компонент доступен и в продакшене: им пользуются на демо, чтобы показать
 * SMB- и Enterprise-ветку без отдельного аккаунта. Выбор хранится в
 * `localStorage` этого браузера, поэтому демо переживает перезагрузку.
 */

const STORAGE_KEY = 'mono.dashboard.sim-plan.v1';
const EVENT = 'mono:dashboard-sim-plan';

/** Что можно имитировать. Значения совпадают с их смыслом в словаре. */
export type SimulatedPlan = 'free' | 'enterprise';

/** Значение селекта «вернуть тариф аккаунта» — не тариф, поэтому отдельно. */
const ACCOUNT_OPTION = 'account';

function readPlan(): SimulatedPlan | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'free' || value === 'enterprise' ? value : null;
  } catch {
    // Приватный режим: имитация просто не сохранится — кабинет продолжит
    // показывать тариф аккаунта, а не упадёт на чтении localStorage.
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
 * `null` — имитации нет, режим определяет тариф аккаунта. Сервер и гидратация
 * тоже получают `null`: localStorage на сервере нет, и иначе разметка
 * селекта разошлась бы с клиентом.
 */
export function useSimulatedPlan(): SimulatedPlan | null {
  return useSyncExternalStore(subscribe, readPlan, () => null);
}

function writePlan(plan: SimulatedPlan | null): void {
  try {
    if (plan) window.localStorage.setItem(STORAGE_KEY, plan);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // см. readPlan
  }

  // storage-событие не приходит в тот же документ, поэтому будим подписчиков
  // сами — иначе селект обновится, а кабинет останется в прежнем режиме.
  window.dispatchEvent(new Event(EVENT));
}

export default function DevPlanToggle({ accountPlan }: { accountPlan: AccountPlan }) {
  const { t } = useDashboardI18n();
  const simulated = useSimulatedPlan();

  // Если имитации нет, селект показывает реальный тариф аккаунта — врать
  // «Free» аккаунту на платном тарифе нельзя даже в демо-режиме.
  const value = simulated ?? ACCOUNT_OPTION;
  const onChange = (next: string) => {
    writePlan(next === 'free' || next === 'enterprise' ? next : null);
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
        <option value="free">{t.overview.planNames.free}</option>
        <option value="enterprise">{t.overview.planNames.enterprise}</option>
      </select>
      {/* Реальный тариф аккаунта держим в доступном описании: иначе непонятно,
          что «Enterprise» — имитация, а аккаунт на самом деле free. */}
      <span className="sr-only">{t.nav.plan(accountPlan)}</span>
    </label>
  );
}
