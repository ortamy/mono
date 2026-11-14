'use client';

import { useSyncExternalStore } from 'react';

/**
 * Настройки админки: клиентские предпочтения одного администратора.
 *
 * Почему localStorage, а не таблица: это персональные переключатели (скрыть
 * HUD, живой MRR, стартовая вкладка, скрытые разделы), а не состояние продукта.
 * Новая таблица потребовала бы миграции и RLS, а пользы для одного админа —
 * ноль. Заодно настройки работают на статическом экспорте, где API нет.
 *
 * Почему свой стор, а не React Context: настройки читают два независимых узла —
 * провайдер Developer Mode (в layout) и панель настроек (внутри SPA). Модульный
 * стор с `useSyncExternalStore` даёт им один источник правды и будит обоих при
 * изменении, без протаскивания провайдеров через дерево.
 *
 * Схема v2 добавила «последнюю открытую» вкладку и скрытые разделы. Ключ v1 не
 * удаляем до первой записи: обновление не должно молча сбросить выбор админа.
 *
 * Всё, что приходит из localStorage, проходит `sanitize`: чужая запись или
 * старый формат не должны ломать админку.
 */

export interface AdminSettings {
  /** Показывать Developer Mode (островок и лист). */
  devModeEnabled: boolean;
  /** Обновлять MRR в островке каждую минуту. */
  liveMrr: boolean;
  /** Вкладка, которая открывается на /admin: id из TABS или 'last'. */
  startTab: string;
  /** Последняя открытая рабочая вкладка — источник для startTab = 'last'. */
  lastTab: string;
  /** Разделы, скрытые из меню (id из TABS). «Обзор» скрыть нельзя. */
  hiddenTabs: string[];
}

export const ADMIN_SETTINGS_KEY = 'mono.admin.settings.v2';
/** Первая схема: читаем как fallback, чтобы не потерять выбор при обновлении. */
const LEGACY_SETTINGS_KEY = 'mono.admin.settings.v1';

const TAB_ID_RE = /^[a-z-]{2,32}$/;
const MAX_HIDDEN_TABS = 32;

export const ADMIN_SETTINGS_DEFAULTS: AdminSettings = {
  devModeEnabled: true,
  liveMrr: true,
  startTab: 'overview',
  lastTab: 'overview',
  hiddenTabs: [],
};

/**
 * Разделы, скрытые из сайдбара принудительно (Sprint 0: «Воронки»).
 *
 * Это не персональная настройка, а решение продукта: раздел убирается из меню,
 * но остаётся в TABS и по прямому адресу /admin/funnels — иначе сломались бы
 * прямые ссылки и навигация с клавиатуры. Держим отдельно от `hiddenTabs`,
 * чтобы вкладку нельзя было вернуть переключателем в настройках интерфейса.
 */
export const ADMIN_FORCED_HIDDEN_TABS = ['funnels'] as const;

const listeners = new Set<() => void>();
let cache: AdminSettings = ADMIN_SETTINGS_DEFAULTS;
let hydrated = false;

/** Оставляем только известные id разделов: «Обзор» и «Настройки» не скрываются. */
function sanitizeHiddenTabs(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const ids = value.filter(
    (item): item is string => typeof item === 'string' && TAB_ID_RE.test(item),
  );

  return Array.from(new Set(ids))
    .filter((id) => id !== 'overview' && id !== 'settings')
    .slice(0, MAX_HIDDEN_TABS);
}

/** Пропускаем только известные поля нужного типа, остальное игнорируем. */
export function sanitizeAdminSettings(raw: unknown): Partial<AdminSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const source = raw as Record<string, unknown>;
  const next: Partial<AdminSettings> = {};

  if (typeof source.devModeEnabled === 'boolean') next.devModeEnabled = source.devModeEnabled;
  if (typeof source.liveMrr === 'boolean') next.liveMrr = source.liveMrr;
  if (typeof source.startTab === 'string' && TAB_ID_RE.test(source.startTab)) {
    next.startTab = source.startTab;
  }
  if (typeof source.lastTab === 'string' && TAB_ID_RE.test(source.lastTab)) {
    next.lastTab = source.lastTab;
  }
  if (Array.isArray(source.hiddenTabs)) {
    next.hiddenTabs = sanitizeHiddenTabs(source.hiddenTabs);
  }

  return next;
}

function parseSettings(raw: string): AdminSettings {
  return { ...ADMIN_SETTINGS_DEFAULTS, ...sanitizeAdminSettings(JSON.parse(raw)) };
}

function readFromStorage(): AdminSettings {
  if (typeof window === 'undefined') return ADMIN_SETTINGS_DEFAULTS;

  try {
    const current = window.localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (current) return parseSettings(current);
  } catch {
    // Битый JSON в v2 — не повод терять выбор из v1: пробуем старый ключ ниже.
  }

  try {
    const legacy = window.localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (legacy) return parseSettings(legacy);
  } catch {
    // Запрещённый localStorage — работаем на дефолтах.
  }

  return ADMIN_SETTINGS_DEFAULTS;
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

/**
 * Обновить настройки: слияние с текущими, запись в localStorage, оповещение.
 *
 * Возвращает `false`, если браузер запретил запись (приватный режим). Значение
 * в памяти всё равно обновляется: панель должна показать выбор и честно
 * сказать, что он не переживёт перезагрузку, а не делать вид, что всё saved.
 */
export function updateAdminSettings(patch: Partial<AdminSettings>): boolean {
  cache = { ...snapshot(), ...sanitizeAdminSettings(patch) };

  let persisted = true;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(cache));
      window.localStorage.removeItem(LEGACY_SETTINGS_KEY);
    } catch {
      persisted = false;
    }
  }

  // forEach вместо for-of: target es5 без downlevelIteration.
  listeners.forEach((listener) => listener());

  return persisted;
}

/** Вернуть всё к заводским значениям. Возвращает `false`, если запись не удалась. */
export function resetAdminSettings(): boolean {
  cache = ADMIN_SETTINGS_DEFAULTS;

  let persisted = true;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(ADMIN_SETTINGS_KEY);
      window.localStorage.removeItem(LEGACY_SETTINGS_KEY);
    } catch {
      persisted = false;
    }
  }

  // forEach вместо for-of: target es5 без downlevelIteration.
  listeners.forEach((listener) => listener());

  return persisted;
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
