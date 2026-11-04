'use client';

import { useSyncExternalStore } from 'react';

/**
 * Настройки админки: клиентские предпочтения одного администратора.
 *
 * Почему localStorage, а не таблица: это персональные переключатели (скрыть
 * HUD, живой MRR, стартовая вкладка), а не состояние продукта. Новая таблица
 * потребовала бы миграции и RLS, а пользы для одного админа — ноль. Заодно
 * настройки работают на статическом экспорте, где API нет.
 *
 * Почему свой стор, а не React Context: настройки читают два независимых узла —
 * провайдер Developer Mode (в layout) и панель настроек (внутри SPA). Модульный
 * стор с `useSyncExternalStore` даёт им один источник правды и будит обоих при
 * изменении, без протаскивания провайдеров через дерево.
 *
 * Всё, что приходит из localStorage, проходит `sanitize`: чужая запись или
 * старый формат не должны ломать админку.
 */

export interface AdminSettings {
  /** Показывать Developer Mode (островок и лист). */
  devModeEnabled: boolean;
  /** Обновлять MRR в островке каждую минуту. */
  liveMrr: boolean;
  /** Вкладка, которая открывается на /admin (id из TABS). */
  startTab: string;
}

export const ADMIN_SETTINGS_KEY = 'mono.admin.settings.v1';

export const ADMIN_SETTINGS_DEFAULTS: AdminSettings = {
  devModeEnabled: true,
  liveMrr: true,
  startTab: 'overview',
};

const listeners = new Set<() => void>();
let cache: AdminSettings = ADMIN_SETTINGS_DEFAULTS;
let hydrated = false;

/** Пропускаем только известные поля нужного типа, остальное игнорируем. */
export function sanitizeAdminSettings(raw: unknown): Partial<AdminSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const source = raw as Record<string, unknown>;
  const next: Partial<AdminSettings> = {};

  if (typeof source.devModeEnabled === 'boolean') next.devModeEnabled = source.devModeEnabled;
  if (typeof source.liveMrr === 'boolean') next.liveMrr = source.liveMrr;
  if (typeof source.startTab === 'string' && /^[a-z-]{2,32}$/.test(source.startTab)) {
    next.startTab = source.startTab;
  }

  return next;
}

function readFromStorage(): AdminSettings {
  if (typeof window === 'undefined') return ADMIN_SETTINGS_DEFAULTS;

  try {
    const raw = window.localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (!raw) return ADMIN_SETTINGS_DEFAULTS;
    return { ...ADMIN_SETTINGS_DEFAULTS, ...sanitizeAdminSettings(JSON.parse(raw)) };
  } catch {
    // Битый JSON или запрещённый localStorage — работаем на дефолтах.
    return ADMIN_SETTINGS_DEFAULTS;
  }
}

function snapshot(): AdminSettings {
  if (!hydrated) {
    cache = readFromStorage();
    hydrated = true;
  }
  return cache;
}

export function getAdminSettings(): AdminSettings {
  return snapshot();
}

/** Обновить настройки: слияние с текущими, запись в localStorage, оповещение. */
export function updateAdminSettings(patch: Partial<AdminSettings>): void {
  cache = { ...snapshot(), ...sanitizeAdminSettings(patch) };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(cache));
    } catch {
      // Приватный режим Safari: настройки живут до перезагрузки.
    }
  }

  // forEach вместо for-of: target es5 без downlevelIteration.
  listeners.forEach((listener) => listener());
}

/** Вернуть всё к заводским значениям. */
export function resetAdminSettings(): void {
  cache = ADMIN_SETTINGS_DEFAULTS;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(ADMIN_SETTINGS_KEY);
    } catch {
      // См. updateAdminSettings.
    }
  }

  // forEach вместо for-of: target es5 без downlevelIteration.
  listeners.forEach((listener) => listener());
}

export function subscribeAdminSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Синхронизация между вкладками админки: в одной поменяли — во второй применилось. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== ADMIN_SETTINGS_KEY) return;
    cache = readFromStorage();
    hydrated = true;
    // forEach вместо for-of: target es5 без downlevelIteration.
  listeners.forEach((listener) => listener());
  });
}

/** Хук для компонентов: настройки и их изменения. */
export function useAdminSettings(): AdminSettings {
  return useSyncExternalStore(subscribeAdminSettings, snapshot, () => ADMIN_SETTINGS_DEFAULTS);
}
