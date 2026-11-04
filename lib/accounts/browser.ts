'use client';

import {
  FREE_DIALOGS,
  generateApiKey,
  normalizeDomain,
  normalizeEmail,
  usageOf,
  type Account,
  type AccountUsage,
  type AuthMode,
  type AuthResult,
  type ChatLogEntry,
} from './types';
import {
  DEMO_CLINIC_NAME,
  DEMO_EMAIL,
  DEMO_KNOWLEDGE,
  DEMO_PASSWORD,
  DEMO_QUICK_REPLIES,
  demoChatLogs,
} from './demo';
import {
  defaultWelcomeMessage,
  mergeWidgetAppearance,
  widgetAppearanceOf,
  type WidgetPatch,
} from '../widget-config';
import { normalizeIntegrationUrl } from '../integrations/url-policy';

/**
 * Клиентский слой авторизации.
 *
 * Работает в двух режимах и выбирает их сам, пробуя сервер:
 *
 *   server — есть Node-рантайм (Render, `next dev`): регистрация уходит в
 *            /api/account/*, а серверный стор пишет в Supabase (accounts,
 *            account_sessions, account_chat_logs) или в файловый fallback,
 *            пока миграция 003_admin_core.sql не выполнена;
 *   mock   — серверных роутов нет (статический экспорт на GitHub Pages, где
 *            живёт витрина): аккаунт и журнал диалогов лежат в localStorage.
 *
 * Браузер не подключается к Supabase напрямую: service_role-ключ нельзя
 * отдавать в клиент, а anon-ключ с RLS потребовал бы отдельной политики на
 * каждую таблицу с PII. Поэтому единственный путь к базе — /api/account/*.
 *
 * Режим запоминается в сессии, чтобы не пробовать сервер на каждый рендер.
 */

const STORAGE = {
  token: 'mono.auth.token.v1',
  account: 'mono.auth.account.v1',
  mode: 'mono.auth.mode.v1',
  mockAccounts: 'mono.auth.mock-accounts.v1',
  mockLogs: 'mono.auth.mock-logs.v1',
} as const;

export interface AccountPatch {
  clinicName?: string;
  domain?: string;
  knowledge?: string;
  widgetEnabled?: boolean;
  /** White-label оформление: цвета, логотип, приветствие, кнопки, язык. */
  widget?: WidgetPatch;
  /** Исходящий вебхук заявок; пустая строка выключает. */
  webhookUrl?: string;
  /** Ссылка на ICS-календарь; пустая строка выключает чтение занятости. */
  icsUrl?: string;
  /** Telegram-чат клиента для заявок и HITL; пустая строка — общий чат студии. */
  telegramChatId?: string;
  onboarding?: Partial<Account['onboarding']>;
}

interface MockAccount extends Account {
  passwordHash: string;
  passwordSalt: string;
}

interface MockStore {
  accounts: MockAccount[];
  sessions: Record<string, { accountId: string; createdAt: string }>;
}

/* -------------------------------------------------------------------------- */
/* localStorage-хелперы                                                       */
/* -------------------------------------------------------------------------- */

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readJson<T>(key: string, fallback: T): T {
  if (!canUseStorage()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Приватный режим/переполнение: flow продолжается, но без сохранения.
  }
}

function readString(key: string): string {
  if (!canUseStorage()) return '';
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeString(key: string, value: string): void {
  if (!canUseStorage()) return;
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // см. writeJson
  }
}

/* -------------------------------------------------------------------------- */
/* Пароли в мок-режиме                                                        */
/* -------------------------------------------------------------------------- */

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(buffer);
  } else {
    for (let index = 0; index < bytes; index += 1) buffer[index] = Math.floor(Math.random() * 256);
  }
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Хеш пароля для мок-режима. Это не замена настоящему хешированию: данные
 * лежат в браузере пользователя, и защищают они только от чтения пароля из
 * DevTools «в открытом виде». Настоящая проверка — на сервере (scrypt).
 */
async function mockHash(password: string, salt: string): Promise<string> {
  const value = `${salt}:${password}`;
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoObj && cryptoObj.subtle && typeof cryptoObj.subtle.digest === 'function') {
    const digest = await cryptoObj.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  // http на локальной сети: subtle недоступен, оставляем детерминированный
  // (не криптостойкий) отпечаток — иначе мок-вход просто не работал бы.
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) | 0;
  }
  return `djb2-${(hash >>> 0).toString(16)}`;
}

/* -------------------------------------------------------------------------- */
/* Мок-хранилище                                                              */
/* -------------------------------------------------------------------------- */

function readMockStore(): MockStore {
  const store = readJson<MockStore>(STORAGE.mockAccounts, { accounts: [], sessions: {} });
  return {
    accounts: Array.isArray(store.accounts) ? store.accounts : [],
    sessions: store.sessions && typeof store.sessions === 'object' ? store.sessions : {},
  };
}

function mockLogs(clientId: string): ChatLogEntry[] {
  const all = readJson<ChatLogEntry[]>(STORAGE.mockLogs, []);
  return Array.isArray(all) ? all.filter((entry) => entry.clientId === clientId) : [];
}

/**
 * Журнал демо-компании в мок-режиме. Идемпотентно: если у аккаунта уже есть
 * записи (человек заходил в демо раньше), второй раз не дублируем — иначе
 * расход лимита в кабинете рос бы с каждым нажатием кнопки «Демо».
 */
function seedDemoMockLogs(clientId: string): void {
  const all = readJson<ChatLogEntry[]>(STORAGE.mockLogs, []);
  const logs = Array.isArray(all) ? all : [];
  if (logs.some((entry) => entry.clientId === clientId)) return;
  writeJson(STORAGE.mockLogs, [...logs, ...demoChatLogs(clientId)]);
}

export function mockUsage(account: Account): AccountUsage {
  return usageOf(mockLogs(account.id), account.plan, FREE_DIALOGS);
}

/** Запись диалога в мок-журнал. Используется демо-проверкой виджета в кабинете. */
export function recordMockDialog(account: Account, dialogId: string, role: 'user' | 'assistant', message: string): void {
  const all = readJson<ChatLogEntry[]>(STORAGE.mockLogs, []);
  all.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    clientId: account.id,
    dialogId,
    role,
    message: message.slice(0, 2000),
    createdAt: new Date().toISOString(),
  });
  writeJson(STORAGE.mockLogs, all.slice(-2000));
}

function persistSession(token: string, account: Account, mode: AuthMode): void {
  writeString(STORAGE.token, token);
  writeJson(STORAGE.account, account);
  writeString(STORAGE.mode, mode);
}

function clearSession(): void {
  writeString(STORAGE.token, '');
  writeJson(STORAGE.account, null);
  writeString(STORAGE.mode, '');
}

/** Локальная копия аккаунта: нужна для мгновенного рендера до ответа сервера. */
export function cachedAccount(): Account | null {
  const account = readJson<Account | null>(STORAGE.account, null);
  if (!account || !account.id) return null;

  // Копия могла быть записана до white-label: форма настроек и шапка кабинета
  // ждут полный объект widget, а не undefined.
  return {
    ...account,
    widget: widgetAppearanceOf(account.widget, account.clinicName),
    webhookUrl: account.webhookUrl ?? '',
    icsUrl: account.icsUrl ?? '',
  };
}

export function sessionToken(): string {
  return readString(STORAGE.token);
}

export function sessionMode(): AuthMode | null {
  const mode = readString(STORAGE.mode);
  return mode === 'server' || mode === 'mock' ? mode : null;
}

/* -------------------------------------------------------------------------- */
/* Серверные вызовы                                                           */
/* -------------------------------------------------------------------------- */

interface ApiError {
  error?: string;
}

class OfflineError extends Error {}

async function callApi<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, headers, ...rest } = init;
  const requestHeaders: Record<string, string> = {
    'content-type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) requestHeaders.authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(path, { ...rest, headers: requestHeaders, cache: 'no-store' });
  } catch {
    throw new OfflineError('API недоступен');
  }

  // 404/405/501 — статический хостинг: роутов нет, это не ошибка клиента.
  if (response.status === 404 || response.status === 405 || response.status === 501) {
    throw new OfflineError('API недоступен');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new OfflineError('API недоступен');
  }

  const payload = (await response.json()) as T & ApiError;

  if (!response.ok) {
    throw new Error(payload.error || 'Не удалось выполнить запрос');
  }

  return payload;
}

/* -------------------------------------------------------------------------- */
/* Публичный API                                                              */
/* -------------------------------------------------------------------------- */

export interface AuthSnapshot {
  account: Account | null;
  usage: AccountUsage;
  mode: AuthMode;
}

function mockRegister(input: { email: string; password: string; clinicName?: string }): Promise<AuthResult> {
  const email = normalizeEmail(input.email);
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('Укажите корректный email');
  }
  if (input.password.length < 8) {
    throw new Error('Пароль должен быть не короче 8 символов');
  }

  const store = readMockStore();
  if (store.accounts.some((account) => account.email === email)) {
    throw new Error('Аккаунт с таким email уже есть — войдите');
  }

  const salt = randomHex(16);
  const clinicName = (input.clinicName || '').trim().slice(0, 120);

  return mockHash(input.password, salt).then((passwordHash) => {
    const account: MockAccount = {
      id: `mock_${randomHex(8)}`,
      email,
      clinicName,
      domain: '',
      apiKey: generateApiKey(),
      knowledge: '',
      plan: 'free',
      createdAt: new Date().toISOString(),
      onboarding: { clinicName: clinicName.length > 0, knowledge: false, snippet: false },
      widgetEnabled: true,
      widget: widgetAppearanceOf(undefined, clinicName),
      webhookUrl: '',
      icsUrl: '',
      passwordHash,
      passwordSalt: salt,
    };

    const token = randomHex(24);
    store.accounts.push(account);
    store.sessions[token] = { accountId: account.id, createdAt: new Date().toISOString() };
    writeJson(STORAGE.mockAccounts, store);

    const { passwordHash: _hash, passwordSalt: _salt, ...publicPart } = account;
    persistSession(token, publicPart, 'mock');
    return { token, account: publicPart, mode: 'mock' as AuthMode };
  });
}

function mockLogin(email: string, password: string): Promise<AuthResult> {
  const normalized = normalizeEmail(email);
  const store = readMockStore();
  const account = store.accounts.find((item) => item.email === normalized);

  if (!account) {
    throw new Error('Неверный email или пароль');
  }

  return mockHash(password, account.passwordSalt).then((hash) => {
    if (hash !== account.passwordHash) {
      throw new Error('Неверный email или пароль');
    }

    const token = randomHex(24);
    store.sessions[token] = { accountId: account.id, createdAt: new Date().toISOString() };
    writeJson(STORAGE.mockAccounts, store);

    const { passwordHash: _hash, passwordSalt: _salt, ...publicPart } = account;
    persistSession(token, publicPart, 'mock');
    return { token, account: publicPart, mode: 'mock' as AuthMode };
  });
}

/**
 * Демо-вход в мок-режиме (статический экспорт на GitHub Pages, API нет).
 *
 * Аккаунт собирается из той же фикстуры, что и на сервере (lib/accounts/demo),
 * поэтому кабинет на Render и на витрине показывает одну компанию и одни
 * диалоги. Пароль тоже хешируется: демо-вход идёт тем же путём, что обычный,
 * и не требует отдельной ветки «просто пусти».
 */
async function mockDemoLogin(): Promise<AuthResult> {
  const store = readMockStore();
  let account = store.accounts.find((item) => item.email === DEMO_EMAIL);

  if (!account) {
    const salt = randomHex(16);
    account = {
      id: `demo_${randomHex(8)}`,
      email: DEMO_EMAIL,
      clinicName: DEMO_CLINIC_NAME,
      domain: '',
      apiKey: generateApiKey(),
      knowledge: DEMO_KNOWLEDGE,
      plan: 'free',
      createdAt: new Date().toISOString(),
      onboarding: { clinicName: true, knowledge: true, snippet: true },
      widgetEnabled: true,
      widget: widgetAppearanceOf({ quickReplies: DEMO_QUICK_REPLIES }, DEMO_CLINIC_NAME),
      webhookUrl: '',
      icsUrl: '',
      passwordHash: await mockHash(DEMO_PASSWORD, salt),
      passwordSalt: salt,
    };
    store.accounts.push(account);
  }

  seedDemoMockLogs(account.id);

  const token = randomHex(24);
  store.sessions[token] = { accountId: account.id, createdAt: new Date().toISOString() };
  writeJson(STORAGE.mockAccounts, store);

  const { passwordHash: _hash, passwordSalt: _salt, ...publicPart } = account;
  persistSession(token, publicPart, 'mock');
  return { token, account: publicPart, mode: 'mock' };
}

export async function signUp(input: { email: string; password: string; clinicName?: string }): Promise<AuthResult> {
  try {
    const result = await callApi<{ ok: true; token: string; account: Account }>('/api/account/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    persistSession(result.token, result.account, 'server');
    return { token: result.token, account: result.account, mode: 'server' };
  } catch (error) {
    if (error instanceof OfflineError) {
      return mockRegister(input);
    }
    throw error;
  }
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  try {
    const result = await callApi<{ ok: true; token: string; account: Account }>('/api/account/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    persistSession(result.token, result.account, 'server');
    return { token: result.token, account: result.account, mode: 'server' };
  } catch (error) {
    if (error instanceof OfflineError) {
      return mockLogin(email, password);
    }
    throw error;
  }
}

/**
 * Демо-вход одним нажатием: те же креды, что у обычного входа, но выбирать
 * их не нужно. Сервер (/api/account/login) сам восстанавливает демо-аккаунт,
 * если файловый стор потерян, поэтому отдельного «демо-роута» нет: логика
 * входа остаётся ровно одна. Без API (статический экспорт) — мок-режим.
 */
export async function signInDemo(): Promise<AuthResult> {
  try {
    const result = await callApi<{ ok: true; token: string; account: Account }>('/api/account/login', {
      method: 'POST',
      body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
    });
    persistSession(result.token, result.account, 'server');
    return { token: result.token, account: result.account, mode: 'server' };
  } catch (error) {
    if (error instanceof OfflineError) {
      return mockDemoLogin();
    }
    throw error;
  }
}

export async function signOut(): Promise<void> {
  const token = sessionToken();
  const mode = sessionMode();
  clearSession();

  if (mode === 'server' || (!mode && token)) {
    try {
      await callApi('/api/account/logout', { method: 'POST', token: token || undefined });
    } catch {
      // Токен всё равно удалён локально: сессия на сервере истечёт сама.
    }
    return;
  }

  // Мок-режим: сессия живёт только в localStorage, сервера нет. Удаляем
  // локальную запись и не трогаем HttpOnly-куку — её мог поставить серверный
  // вход в том же браузере, но тогда выше сработала бы ветка mode === 'server'.
  if (mode === 'mock') {
    if (token) {
      const store = readMockStore();
      delete store.sessions[token];
      writeJson(STORAGE.mockAccounts, store);
    }
    return;
  }

  // Режим ещё не определён, токена нет, но кука могла быть поставлена сервером
  // (например, localStorage очистили вручную). Серверный logout уберёт её.
  try {
    await callApi('/api/account/logout', { method: 'POST' });
  } catch {
    // см. выше
  }
}

/**
 * Текущее состояние: сначала локальная копия (мгновенный рендер), затем
 * уточнение с сервера, если сессия серверная.
 */
export async function currentSnapshot(): Promise<AuthSnapshot | null> {
  const token = sessionToken();
  const cached = cachedAccount();
  const mode = sessionMode();

  if (!token || !cached) return null;

  if (mode === 'server') {
    try {
      const result = await callApi<{ ok: true; account: Account; usage: AccountUsage }>('/api/account/me', {
        method: 'GET',
        token,
      });
      writeJson(STORAGE.account, result.account);
      return { account: result.account, usage: result.usage, mode: 'server' };
    } catch (error) {
      if (error instanceof OfflineError) {
        return { account: cached, usage: mockUsage(cached), mode: 'mock' };
      }
      // 401 — сессия на сервере пропала (рестарт процесса): разлогиниваемся.
      clearSession();
      return null;
    }
  }

  return { account: cached, usage: mockUsage(cached), mode: 'mock' };
}

/** Сохранение профиля: онбординг, база знаний, домен, выключатель виджета. */
export async function saveAccount(patch: AccountPatch): Promise<AuthSnapshot> {
  const token = sessionToken();
  const cached = cachedAccount();
  const mode = sessionMode();

  if (!cached) throw new Error('Нужно войти в аккаунт');

  if (mode === 'server' && token) {
    const result = await callApi<{ ok: true; account: Account; usage: AccountUsage }>('/api/account/me', {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
    writeJson(STORAGE.account, result.account);
    return { account: result.account, usage: result.usage, mode: 'server' };
  }

  // Мок-режим: правим локальную копию и хранилище аккаунтов.
  const next: Account = { ...cached };

  if (typeof patch.clinicName === 'string') {
    const previousName = next.clinicName;
    next.clinicName = patch.clinicName.trim().slice(0, 120);
    next.onboarding = { ...next.onboarding, clinicName: next.clinicName.length > 0 };

    // То же правило, что на сервере: приветствие по умолчанию следует за
    // названием компании, а переписанное вручную остаётся как есть.
    const current = widgetAppearanceOf(next.widget, previousName);
    const wasDefault = current.welcomeMessage === defaultWelcomeMessage(previousName, current.lang);
    next.widget = {
      ...current,
      welcomeMessage: wasDefault
        ? defaultWelcomeMessage(next.clinicName, current.lang)
        : current.welcomeMessage,
    };
  }
  if (typeof patch.domain === 'string') {
    next.domain = normalizeDomain(patch.domain).slice(0, 190);
  }
  if (typeof patch.knowledge === 'string') {
    next.knowledge = patch.knowledge.slice(0, 200_000);
    next.onboarding = { ...next.onboarding, knowledge: next.knowledge.trim().length > 0 };
  }
  if (typeof patch.widgetEnabled === 'boolean') {
    next.widgetEnabled = patch.widgetEnabled;
  }
  if (typeof patch.webhookUrl === 'string') {
    next.webhookUrl = normalizeIntegrationUrl(patch.webhookUrl, 'webhook');
  }
  if (typeof patch.icsUrl === 'string') {
    next.icsUrl = normalizeIntegrationUrl(patch.icsUrl, 'ics');
  }
  if (typeof patch.telegramChatId === 'string') {
    next.telegramChatId = patch.telegramChatId.trim().slice(0, 64);
  }
  if (patch.widget) {
    const current = widgetAppearanceOf(next.widget, next.clinicName);
    const wasDefault = current.welcomeMessage === defaultWelcomeMessage(next.clinicName, current.lang);
    next.widget = mergeWidgetAppearance(current, patch.widget, next.clinicName);

    if (wasDefault && patch.widget.welcomeMessage === undefined) {
      next.widget.welcomeMessage = defaultWelcomeMessage(next.clinicName, next.widget.lang);
    }
  }
  if (patch.onboarding) {
    next.onboarding = { ...next.onboarding, ...patch.onboarding };
  }

  const store = readMockStore();
  const index = store.accounts.findIndex((item) => item.id === next.id);
  if (index >= 0) {
    store.accounts[index] = { ...store.accounts[index], ...next };
    writeJson(STORAGE.mockAccounts, store);
  }

  writeJson(STORAGE.account, next);
  return { account: next, usage: mockUsage(next), mode: 'mock' };
}

/** Перевыпуск ключа. Старый ключ умирает сразу и в мок-режиме, и на сервере. */
export async function regenerateApiKey(): Promise<Account> {
  const token = sessionToken();
  const cached = cachedAccount();
  const mode = sessionMode();

  if (!cached) throw new Error('Нужно войти в аккаунт');

  if (mode === 'server' && token) {
    const result = await callApi<{ ok: true; account: Account }>('/api/account/key', { method: 'POST', token });
    writeJson(STORAGE.account, result.account);
    return result.account;
  }

  const next: Account = { ...cached, apiKey: generateApiKey() };
  const store = readMockStore();
  const index = store.accounts.findIndex((item) => item.id === next.id);
  if (index >= 0) {
    store.accounts[index] = { ...store.accounts[index], apiKey: next.apiKey };
    writeJson(STORAGE.mockAccounts, store);
  }
  writeJson(STORAGE.account, next);
  return next;
}
