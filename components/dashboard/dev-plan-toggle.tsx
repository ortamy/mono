'use client';

import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import type { DashboardTier } from '@/lib/accounts/types';
import { useDashboardI18n } from './i18n';

/**
 * Переключатель вида кабинета — для демонстрации всех веток продукта.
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
 * Пункта «аккаунт» больше нет: он не был отдельным видом, а снимал имитацию и
 * показывал реальный сегмент аккаунта. На демо-аккаунте реальный сегмент —
 * Enterprise, поэтому пункт выглядел дублем «Enterprise». Теперь, когда
 * имитации нет, селект просто показывает сегмент аккаунта: выбранная подпись
 * всегда совпадает с тем, что на экране.
 *
 * «Партнёрство» — не сегмент кабинета и не значение `DashboardTier`: это
 * демо-вид отдельного продукта `/partners/dashboard` с собственной сессией.
 * Значение живёт только в имитации и не попадает ни в аккаунт, ни в БД.
 *
 * Старое значение `free` в localStorage читается как `smb`: хранилище не
 * сбрасывается, а прежний выбор продолжает работать.
 */

const STORAGE_KEY = 'mono.dashboard.sim-plan.v1';
const EVENT = 'mono:dashboard-sim-plan';

/** Пункт «Партнёрство»: демо-вид партнёрского кабинета, а не сегмент. */
export const PARTNER_VIEW = 'partner' as const;

/** Что можно включить переключателем. Значения сегментов совпадают с `DashboardTier`. */
export type SimulatedView = DashboardTier | typeof PARTNER_VIEW;

function readTier(): SimulatedView | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    // `free` — историческое значение: раньше имитация была тарифом, а не
    // сегментом. Читаем его как SMB, чтобы не сбрасывать выбор пользователя.
    if (value === 'free' || value === 'smb') return 'smb';
    if (value === 'mid' || value === 'mid-market') return 'mid';
    if (value === 'enterprise') return 'enterprise';
    if (value === PARTNER_VIEW) return PARTNER_VIEW;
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
export function useSimulatedPlan(): SimulatedView | null {
  return useSyncExternalStore(subscribe, readTier, () => null);
}

function writeTier(tier: SimulatedView | null): void {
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

  // Имитации нет — показываем реальный сегмент аккаунта: подпись селекта не
  // должна расходиться с тем, что нарисовано. Врать «SMB» аккаунту с купленной
  // автоматизацией нельзя даже в демо-режиме.
  const value = simulated ?? accountTier;
  const onChange = (next: string) => {
    if (next === PARTNER_VIEW) return writeTier(PARTNER_VIEW);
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
        <option value="smb">{t.header.simPlanSmb}</option>
        <option value="mid">{t.header.simPlanMid}</option>
        <option value="enterprise">{t.header.simPlanEnterprise}</option>
        <option value={PARTNER_VIEW}>{t.header.simPlanPartner}</option>
      </select>
      {/* Реальный сегмент держим в доступном описании: иначе непонятно, что
          «Enterprise» — имитация, а аккаунт на самом деле SMB. */}
      <span className="sr-only">{t.nav.plan(accountTier)}</span>
    </label>
  );
}
