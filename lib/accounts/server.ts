import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  FREE_DIALOGS,
  countDialogs,
  generateApiKey,
  isSelfServeKey,
  normalizeDomain,
  normalizeEmail,
  usageOf,
  type Account,
  type AccountUsage,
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
import type { AdminAccountRow, AdminAccountStatus } from '@/lib/admin/types';

/**
 * Серверный реестр self-serve клиентов.
 *
 * Почему файл, а не Supabase: проект Supabase (`ddqzvuirdjubquhhrgys`) сейчас не
 * резолвится, а сама фича нужна раньше, чем база. Форма записи намеренно
 * повторяет таблицы `clients` + `chat_logs`, чтобы переезд был заменой одного
 * модуля (как это уже сделано для пилотных клиентов в lib/pilot-clients.ts).
 *
 * Ограничения, о которых нужно помнить:
 *   - файл живёт на диске инстанса; на Render бесплатный диск эфемерный и
 *     аккаунты теряются при рестарте (заявки в tmp-demo-leads ведут себя так же);
 *   - запись не атомарна между инстансами: подходит для демо и одного Node-
 *     процесса, для реальной нагрузки нужна база.
 *
 * Модуль импортируется только серверными роутами: `node:fs` в клиентский бандл
 * попасть не должен.
 */

const STORE_PATH = process.env.MONO_ACCOUNT_STORE || join(process.cwd(), 'data', 'accounts.json');

/** Журнал диалогов на клиента. Больше держать смысла нет: лимит — 200. */
const MAX_LOGS_PER_CLIENT = 500;

interface StoredAccount extends Account {
  /** scrypt-хеш пароля. Открытый пароль не хранится никогда. */
  passwordHash: string;
  passwordSalt: string;
}

interface StoredSession {
  accountId: string;
  createdAt: string;
}

interface StoreShape {
  accounts: StoredAccount[];
  sessions: Record<string, StoredSession>;
  chatLogs: ChatLogEntry[];
}

const EMPTY_STORE: StoreShape = { accounts: [], sessions: {}, chatLogs: [] };

/**
 * Очередь записи. Все мутации идут через неё, иначе два параллельных запроса
 * прочитают один файл, каждый добавит свой аккаунт и второй перезапишет первый.
 */
let writeQueue: Promise<unknown> = Promise.resolve();

function readStore(): StoreShape {
  if (!existsSync(STORE_PATH)) return { ...EMPTY_STORE };

  try {
    const parsed = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as Partial<StoreShape>;
    return {
      accounts: Array.isArray(parsed.accounts) ? (parsed.accounts as StoredAccount[]) : [],
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      chatLogs: Array.isArray(parsed.chatLogs) ? (parsed.chatLogs as ChatLogEntry[]) : [],
    };
  } catch (error) {
    // Битый файл не должен ронять регистрацию целиком: начинаем с пустого стора
    // и пишем в лог, иначе ошибка выглядит как «регистрация не работает».
    console.error('[accounts] store is not readable, starting empty:', error instanceof Error ? error.message : error);
    return { ...EMPTY_STORE };
  }
}

function writeStore(store: StoreShape): void {
  mkdirSync(dirname(STORE_PATH), { recursive: true });
  // Пишем во временный файл и переименовываем: падение посреди записи не
  // оставит полуразобранный JSON, из-за которого теряются все аккаунты.
  const tempPath = `${STORE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  renameSync(tempPath, STORE_PATH);
}

/**
 * Мутация стора под очередью: read → change → write.
 *
 * Возвращает промис, а не значение: задание в очереди выполняется асинхронно.
 * Раньше здесь стоял `return result as T` — из-за приведения типов вызывающий
 * код получал Promise, деструктурировал из него `token`/`account` (оба
 * undefined) и молча терял сессию: регистрация отвечала `{ ok: true }` без
 * токена, а кабинет сразу разлогинивался.
 */
function mutate<T>(change: (store: StoreShape) => T | Promise<T>): Promise<T> {
  const result = writeQueue.then(async () => {
    const store = readStore();
    const value = await change(store);
    writeStore(store);
    return value;
  });

  writeQueue = result.catch(() => undefined);
  return result;
}

/* -------------------------------------------------------------------------- */
/* Пароли и сессии                                                            */
/* -------------------------------------------------------------------------- */

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, account: StoredAccount): boolean {
  const expected = Buffer.from(account.passwordHash, 'hex');
  const actual = Buffer.from(hashPassword(password, account.passwordSalt), 'hex');
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function newToken(): string {
  return randomBytes(32).toString('hex');
}

/** Публичная копия аккаунта: без хеша и соли пароля. */
function publicAccount(account: StoredAccount): Account {
  const { passwordHash: _hash, passwordSalt: _salt, ...rest } = account;
  // У записей, созданных до white-label, поля widget нет. Нормализуем при
  // чтении, а не в каждом роуте: иначе конфиг виджета и кабинет получили бы
  // разные наборы цвета/кнопок для одного и того же клиента.
  return { ...rest, widget: widgetAppearanceOf(rest.widget, rest.clinicName) };
}

/* -------------------------------------------------------------------------- */
/* Демо-кабинет                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Демо-аккаунт для кнопки «Войти в демо-кабинет».
 *
 * Файловый стор на бесплатном Render эфемерный: после рестарта демо-аккаунта
 * нет, а кнопка на витрине должна открывать кабинет с данными, а не ошибку
 * «неверный пароль». Поэтому демо не «заводится однажды скриптом», а
 * восстанавливается сам при входе — так же, как это делает мок-режим в
 * браузере (lib/accounts/browser.ts).
 */
function demoAccount(): StoredAccount {
  const salt = randomBytes(16).toString('hex');

  return {
    id: randomUUID(),
    email: DEMO_EMAIL,
    clinicName: DEMO_CLINIC_NAME,
    domain: '',
    apiKey: generateApiKey(),
    knowledge: DEMO_KNOWLEDGE,
    plan: 'free',
    createdAt: new Date().toISOString(),
    // Демо открывается сразу в кабинет, а не в онбординг: база знаний и ключ
    // уже заполнены, показывать шаги «загрузите базу» незачем.
    onboarding: { clinicName: true, knowledge: true, snippet: true },
    widgetEnabled: true,
    widget: widgetAppearanceOf({ quickReplies: DEMO_QUICK_REPLIES }, DEMO_CLINIC_NAME),
    passwordHash: hashPassword(DEMO_PASSWORD, salt),
    passwordSalt: salt,
  };
}

/**
 * Журнал демо-клиники. Пишется только когда у аккаунта нет ни одной записи:
 * иначе каждый вход добавлял бы дубли диалогов и раздувал расход лимита.
 */
function seedDemoLogs(store: StoreShape, accountId: string): void {
  if (store.chatLogs.some((entry) => entry.clientId === accountId)) return;
  store.chatLogs.push(...demoChatLogs(accountId));
  pruneLogs(store);
}

export interface RegisterInput {
  email: string;
  password: string;
  clinicName?: string;
}

export class AccountError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AccountError';
    this.status = status;
  }
}

/**
 * Демо-аккаунт по требованию: создаёт его, если файл стора пуст или потерян,
 * и досоздаёт журнал диалогов, если у аккаунта их ещё нет. Идемпотентна —
 * повторный вызов возвращает ту же запись, не плодя копий.
 */
export async function ensureDemoAccount(): Promise<Account> {
  return mutate((store) => {
    const existing = store.accounts.find((item) => item.email === DEMO_EMAIL);
    if (existing) {
      seedDemoLogs(store, existing.id);
      return publicAccount(existing);
    }

    const account = demoAccount();
    store.accounts.push(account);
    seedDemoLogs(store, account.id);
    return publicAccount(account);
  });
}

/** Регистрация: создаёт аккаунт, боевой ключ и 200 бесплатных диалогов. */
export async function registerAccount(input: RegisterInput): Promise<{ token: string; account: Account }> {
  const email = normalizeEmail(input.email);
  const password = input.password;

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new AccountError('Укажите корректный email');
  }
  if (password.length < 8) {
    throw new AccountError('Пароль должен быть не короче 8 символов');
  }

  const result = await mutate((store) => {
    if (store.accounts.some((account) => account.email === email)) {
      throw new AccountError('Аккаунт с таким email уже есть — войдите', 409);
    }

    const salt = randomBytes(16).toString('hex');
    const clinicName = (input.clinicName || '').trim().slice(0, 120);

    const account: StoredAccount = {
      id: randomUUID(),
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
      passwordHash: hashPassword(password, salt),
      passwordSalt: salt,
    };

    store.accounts.push(account);
    pruneLogs(store);

    const token = newToken();
    store.sessions[token] = { accountId: account.id, createdAt: new Date().toISOString() };

    return { token, account: publicAccount(account) };
  });

  return result;
}

/** Вход по email и паролю. Токен сессии живёт, пока не выйдешь или не рестартнёшь процесс. */
export async function loginAccount(email: string, password: string): Promise<{ token: string; account: Account }> {
  const normalized = normalizeEmail(email);

  return mutate((store) => {
    let account = store.accounts.find((item) => item.email === normalized);

    // Демо-вход не зависит от состояния диска: если стор потерян или демо ещё
    // не заводили, аккаунт создаётся на месте. Только при верном пароле —
    // иначе демо-креды стали бы способом завести себе аккаунт на любой стор.
    if (!account && normalized === DEMO_EMAIL && password === DEMO_PASSWORD) {
      account = demoAccount();
      store.accounts.push(account);
      seedDemoLogs(store, account.id);
    }

    if (!account || !verifyPassword(password, account)) {
      throw new AccountError('Неверный email или пароль', 401);
    }

    const token = newToken();
    store.sessions[token] = { accountId: account.id, createdAt: new Date().toISOString() };
    return { token, account: publicAccount(account) };
  });
}

/** Аккаунт по токену сессии. null — токен неизвестен (вышли, рестарт, чужой токен). */
export function accountByToken(token: string | null): Account | null {
  if (!token) return null;
  const store = readStore();
  const session = store.sessions[token];
  if (!session) return null;

  const account = store.accounts.find((item) => item.id === session.accountId);
  return account ? publicAccount(account) : null;
}

export async function logoutAccount(token: string | null): Promise<void> {
  if (!token) return;
  await mutate((store) => {
    delete store.sessions[token];
  });
}

/* -------------------------------------------------------------------------- */
/* Профиль и ключи                                                            */
/* -------------------------------------------------------------------------- */

export interface AccountPatch {
  clinicName?: string;
  domain?: string;
  knowledge?: string;
  widgetEnabled?: boolean;
  /** White-label оформление: цвета, логотип, приветствие, кнопки, язык. */
  widget?: WidgetPatch;
  onboarding?: Partial<Account['onboarding']>;
}

/** Обновление профиля из онбординга и настроек кабинета. */
export async function updateAccount(accountId: string, patch: AccountPatch): Promise<Account> {
  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);

    if (typeof patch.clinicName === 'string') {
      const previousName = account.clinicName;
      account.clinicName = patch.clinicName.trim().slice(0, 120);
      account.onboarding.clinicName = account.clinicName.length > 0;

      // Пока приветствие не переписали вручную, оно собирается из названия
      // клиники. Иначе переименование в «Настройках» оставляло бы в виджете
      // старое имя — и владелец не понимал, почему правка не применилась.
      const current = widgetAppearanceOf(account.widget, previousName);
      const wasDefault = current.welcomeMessage === defaultWelcomeMessage(previousName, current.lang);
      account.widget = {
        ...current,
        welcomeMessage: wasDefault
          ? defaultWelcomeMessage(account.clinicName, current.lang)
          : current.welcomeMessage,
      };
    }
    if (typeof patch.domain === 'string') {
      account.domain = normalizeDomain(patch.domain).slice(0, 190);
    }
    if (typeof patch.knowledge === 'string') {
      account.knowledge = patch.knowledge.slice(0, 200_000);
      account.onboarding.knowledge = account.knowledge.trim().length > 0;
    }
    if (typeof patch.widgetEnabled === 'boolean') {
      account.widgetEnabled = patch.widgetEnabled;
    }
    if (patch.widget) {
      const current = widgetAppearanceOf(account.widget, account.clinicName);
      const wasDefault = current.welcomeMessage === defaultWelcomeMessage(account.clinicName, current.lang);
      account.widget = mergeWidgetAppearance(current, patch.widget, account.clinicName);

      // Сменили язык, но не трогали приветствие — переводим его сами.
      if (wasDefault && patch.widget.welcomeMessage === undefined) {
        account.widget.welcomeMessage = defaultWelcomeMessage(account.clinicName, account.widget.lang);
      }
    }
    if (patch.onboarding) {
      account.onboarding = { ...account.onboarding, ...patch.onboarding };
    }

    return publicAccount(account);
  });
}

/**
 * Новый ключ. Старый перестаёт работать сразу: скрипт на сайте клиники
 * отвалится, пока владелец не вставит новый — поэтому в кабинете это действие
 * подтверждается (см. settings в консоли).
 */
export async function rotateApiKey(accountId: string): Promise<Account> {
  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);
    account.apiKey = generateApiKey();
    return publicAccount(account);
  });
}

/* -------------------------------------------------------------------------- */
/* Диалоги                                                                    */
/* -------------------------------------------------------------------------- */

/** Аккаунт по публичному ключу из сниппета. null — ключ не наш. */
export function accountByApiKey(apiKey: string): Account | null {
  if (!apiKey || !isSelfServeKey(apiKey)) return null;
  const store = readStore();
  const account = store.accounts.find((item) => item.apiKey === apiKey);
  return account ? publicAccount(account) : null;
}

export function logsFor(clientId: string, limit = MAX_LOGS_PER_CLIENT): ChatLogEntry[] {
  return readStore()
    .chatLogs.filter((entry) => entry.clientId === clientId)
    .slice(-limit);
}

/** Расход лимита: уникальные диалоги в журнале. */
export function usageFor(account: Pick<Account, 'id' | 'plan'>): AccountUsage {
  return usageOf(logsFor(account.id), account.plan, FREE_DIALOGS);
}

/**
 * Срез стора для админки: все аккаунты без паролей/солей/ключей.
 *
 * Статус считается на сервере, а не в браузере: таблица и аналитика обязаны
 * трактовать «лимит исчерпан» одинаково, а правило про free-тариф живёт в
 * lib/accounts/types.ts.
 */
export function listAccountsForAdmin(): AdminAccountRow[] {
  const store = readStore();

  // Сначала группируем уникальные диалоги по клиенту: считать `dialogId` в Set
  // дешевле, чем перечитывать журнал на каждый аккаунт.
  const dialogsByClient: Record<string, Set<string>> = {};
  for (const entry of store.chatLogs) {
    if (!dialogsByClient[entry.clientId]) dialogsByClient[entry.clientId] = new Set<string>();
    dialogsByClient[entry.clientId].add(entry.dialogId);
  }

  return store.accounts
    .map((account) => {
      const dialogsUsed = dialogsByClient[account.id]?.size ?? 0;

      let status: AdminAccountStatus;
      if (!account.widgetEnabled) {
        // Выключенный виджет важнее исчерпанного лимита: клиент сам остановил
        // бота, и в таблице это должно быть видно, а не выглядеть как упор в лимит.
        status = 'disabled';
      } else if (account.plan !== 'free') {
        status = 'active';
      } else if (dialogsUsed >= FREE_DIALOGS) {
        status = 'limit';
      } else {
        status = 'trial';
      }

      return {
        id: account.id,
        email: account.email,
        clinicName: account.clinicName,
        domain: account.domain,
        plan: account.plan,
        dialogsUsed,
        dialogLimit: FREE_DIALOGS,
        status,
        createdAt: account.createdAt,
      } satisfies AdminAccountRow;
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Запись обмена в журнал диалогов. Не роняет ответ, если хранилище недоступно:
 * потерять строку лога неприятно, но молчание консьержа — хуже.
 */
export function appendChatLogs(
  clientId: string,
  dialogId: string,
  entries: { role: 'user' | 'assistant'; message: string }[],
): void {
  if (!entries.length) return;

  // Огонь-и-забыть: ответ виджета не должен ждать записи журнала. Ошибку
  // гасим здесь, иначе получился бы unhandled rejection на весь процесс.
  void mutate((store) => {
    for (let index = 0; index < entries.length; index += 1) {
      store.chatLogs.push({
        id: randomUUID(),
        clientId,
        dialogId: dialogId.slice(0, 120),
        role: entries[index].role,
        // Тот же предел, что у сообщения в виджете: журнал не должен расти
        // от одного длинного запроса.
        message: entries[index].message.slice(0, 2000),
        createdAt: new Date().toISOString(),
      });
    }
    pruneLogs(store);
  }).catch((error: unknown) => {
    console.error('[accounts] chat log write failed:', error instanceof Error ? error.message : error);
  });
}

/** Сколько диалогов уже было у клиента — для проверки лимита до ответа модели. */
export function dialogsUsed(clientId: string): number {
  return countDialogs(logsFor(clientId));
}

/**
 * Хвост журнала: старые записи удаляются, чтобы файл не рос бесконечно.
 * Лимит считается по уникальным dialogId, поэтому обрезка «с головы» может
 * занизить счётчик — для демо-стора это осознанный компромисс.
 */
function pruneLogs(store: StoreShape): void {
  const byClient: Record<string, ChatLogEntry[]> = {};

  for (let index = 0; index < store.chatLogs.length; index += 1) {
    const entry = store.chatLogs[index];
    (byClient[entry.clientId] ||= []).push(entry);
  }

  const keep: ChatLogEntry[] = [];
  const clientIds = Object.keys(byClient);
  for (let index = 0; index < clientIds.length; index += 1) {
    const logs = byClient[clientIds[index]];
    keep.push(...(logs.length > MAX_LOGS_PER_CLIENT ? logs.slice(-MAX_LOGS_PER_CLIENT) : logs));
  }

  store.chatLogs = keep;
}

/** Стабильный id диалога по умолчанию, если виджет его не прислал. */
export function fallbackDialogId(apiKey: string, seed: string): string {
  return createHash('sha1').update(`${apiKey}:${seed}`).digest('hex').slice(0, 16);
}
