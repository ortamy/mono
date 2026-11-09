import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import type { AdminAccountRow, AdminAccountStatus } from '@/lib/admin/types';
import { normalizeIntegrationUrl } from '@/lib/integrations/url-policy';
import { getSubscription, grantTrial, isSubscriptionLive } from '@/lib/marketplace/subscriptions';
import { billingPlanOf, nextPlanExpiry, planPhaseOf } from './lifecycle';
import {
  FREE_DIALOGS,
  countDialogs,
  dashboardTierOf,
  generateApiKey,
  intelligenceLevelOf,
  isIntelligenceLevel,
  isSelfServeKey,
  normalizeDomain,
  normalizeEmail,
  usageOf,
  type Account,
  type AccountPlan,
  type AccountUsage,
  type ChatLogEntry,
  type DashboardTier,
  type IntelligenceLevel,
  type OnboardingState,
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

/**
 * Серверный реестр self-serve клиентов и их диалогов.
 *
 * Основное хранилище — Supabase (`accounts`, `account_sessions`,
 * `account_chat_logs`). Файловый стор остаётся fallback для локальной
 * разработки, если `SUPABASE_URL` не задан или миграция
 * supabase/migrations/003_admin_core.sql ещё не выполнена. Режим виден в шапке
 * админки: «Supabase» или «Файл».
 *
 * Модуль импортируется только серверными роутами: `node:fs` и service_role
 * key в клиентский бандл попасть не должны. Браузер работает через
 * /api/account/* — прямой доступ к Supabase из кабинета не нужен.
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
 * Очередь записи файлового fallback. Все мутации идут через неё, иначе два
 * параллельных запроса прочитают один файл, каждый добавит свой аккаунт и
 * второй перезапишет первый.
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
/* Пароли и общие правила                                                     */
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
  return {
    ...rest,
    widget: widgetAppearanceOf(rest.widget, rest.clinicName),
    // Поля интеграций появились позже аккаунтов: старые записи читаются как
    // «интеграция выключена», а не как undefined.
    webhookUrl: typeof rest.webhookUrl === 'string' ? rest.webhookUrl : '',
    icsUrl: typeof rest.icsUrl === 'string' ? rest.icsUrl : '',
    // Миграция 077: пусто — заявка уйдёт в общий чат студии. Это осознанный
    // fallback для локальной разработки, а не «клиент настроен».
    telegramChatId: typeof rest.telegramChatId === 'string' ? rest.telegramChatId : '',
    // Поля миграции 018 появились позже аккаунтов. Отсутствие blocked в старом
    // JSON не должно читаться как «заблокирован» — только как false.
    blocked: rest.blocked === true,
    blockedReason: typeof rest.blockedReason === 'string' ? rest.blockedReason : '',
    blockedAt: typeof rest.blockedAt === 'string' ? rest.blockedAt : null,
    planStartedAt: typeof rest.planStartedAt === 'string' ? rest.planStartedAt : null,
    planExpiresAt: typeof rest.planExpiresAt === 'string' ? rest.planExpiresAt : null,
    // Миграция 022: у старых записей и файлового стора роли нет — это `user`,
    // а не undefined, чтобы клиент не решал каждый раз «а вдруг админ».
    role: rest.role === 'admin' ? 'admin' : 'user',
    // Миграция 054: пустой сегмент — не ошибка, а «выведи из тарифа».
    dashboardTier: dashboardTierOf(rest.dashboardTier, rest.plan),
    // Миграция 069: явная настройка важнее сегмента. Миграция 071: истёкший
    // аддон уступает сегменту, но остаётся в админке как «что было выдано».
    intelligenceLevel: intelligenceLevelOf(
      rest.intelligenceLevelPurchased ?? rest.intelligenceLevel,
      dashboardTierOf(rest.dashboardTier, rest.plan),
      rest.intelligenceExpiresAt,
    ),
    intelligenceExpiresAt:
      typeof rest.intelligenceExpiresAt === 'string' ? rest.intelligenceExpiresAt : null,
    // Сырое значение отдаём только валидным: битая строка из файлового стора
    // не должна доезжать до админской ручки как «уровень».
    intelligenceLevelPurchased: isIntelligenceLevel(rest.intelligenceLevelPurchased)
      ? rest.intelligenceLevelPurchased
      : null,
  };
}

function normalizePlan(value: unknown): AccountPlan {
  return value === 'start' || value === 'growth' || value === 'enterprise' ? value : 'free';
}

function normalizeOnboarding(value: unknown, account: Pick<Account, 'clinicName' | 'knowledge'>): OnboardingState {
  const input = value && typeof value === 'object' ? (value as Partial<OnboardingState>) : {};
  return {
    clinicName: Boolean(input.clinicName ?? account.clinicName.trim().length > 0),
    knowledge: Boolean(input.knowledge ?? account.knowledge.trim().length > 0),
    snippet: Boolean(input.snippet),
  };
}

function adminRowOf(
  account: StoredAccount,
  dialogsUsed: number,
  osStatus: AdminAccountRow['osStatus'] = null,
  osPeriodEnd: string | null = null,
): AdminAccountRow {
  const expiresAt = account.planExpiresAt ?? null;
  const osLive = osStatus !== null;
  // «Оплачено до» для OS берём из подписки; обзор потом уточнит его из orders.
  const paidUntil = expiresAt ?? osPeriodEnd;
  const phase = planPhaseOf({ plan: account.plan, expiresAt });

  let status: AdminAccountStatus;
  if (account.blocked === true) {
    // Блокировка администратора — первое, что должно быть видно: это решение
    // человека, а не состояние виджета, и оно важнее всех остальных.
    status = 'blocked';
  } else if (!account.widgetEnabled) {
    // Выключенный виджет важнее исчерпанного лимита: клиент сам остановил
    // бота, и в таблице это должно быть видно, а не выглядеть как упор в лимит.
    status = 'disabled';
  } else if (osStatus === 'trial') {
    status = 'trial';
  } else if (osLive) {
    status = 'active';
  } else if (phase === 'expired') {
    // Именно этот статус администратор ищет глазами раз в месяц: оплачено,
    // но срок вышел, а тариф всё ещё стоит.
    status = 'expired';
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
    intelligenceLevel: intelligenceLevelOf(
      account.intelligenceLevelPurchased ?? account.intelligenceLevel,
      dashboardTierOf(account.dashboardTier, account.plan),
      account.intelligenceExpiresAt,
    ),
    intelligenceLevelPurchased: isIntelligenceLevel(account.intelligenceLevelPurchased)
      ? account.intelligenceLevelPurchased
      : null,
    intelligenceExpiresAt: account.intelligenceExpiresAt ?? null,
    dialogsUsed,
    dialogLimit: FREE_DIALOGS,
    status,
    osStatus,
    createdAt: account.createdAt,
    // Воронка аналитики: «загрузил базу знаний» — это шаг после регистрации.
    // onboarding.knowledge оставлен для старых записей, где knowledge пустой,
    // но флаг уже стоял.
    knowledgeLoaded: account.knowledge.trim().length > 0 || account.onboarding.knowledge,
    // Флаги мастера — для агентов жизненного цикла (онбординг-письма).
    onboarding: account.onboarding,
    blocked: account.blocked === true,
    blockedReason: account.blockedReason ?? '',
    planExpiresAt: expiresAt,
    // Срок из `subscriptions` (OS) или из книги заказов (обзор уточнит).
    paidUntil,
    paidUntilDerived: !expiresAt && Boolean(osPeriodEnd),
    lastPaidAt: null,
    lastPaymentAmount: null,
    lastPaymentCurrency: null,
    lastPaymentMethod: null,
  };
}

/** Общая логика patch-а для файлового и Supabase-стора. */
function applyAccountPatch(account: StoredAccount, patch: AccountPatch): void {
  if (typeof patch.clinicName === 'string') {
    const previousName = account.clinicName;
    account.clinicName = patch.clinicName.trim().slice(0, 120);
    account.onboarding.clinicName = account.clinicName.length > 0;

    // Пока приветствие не переписали вручную, оно собирается из названия
    // компании. Иначе переименование в «Настройках» оставляло бы в виджете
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
  if (typeof patch.webhookUrl === 'string') {
    // Бросает IntegrationUrlError с текстом для кабинета: «нужен https»,
    // «внутренние адреса запрещены». Сохранять заведомо нерабочий URL нельзя —
    // клиент решит, что интеграция включена.
    try {
      account.webhookUrl = normalizeIntegrationUrl(patch.webhookUrl, 'webhook');
    } catch (error) {
      throw new AccountError(error instanceof Error ? error.message : 'Некорректный Webhook URL', 400);
    }
  }
  if (typeof patch.icsUrl === 'string') {
    try {
      account.icsUrl = normalizeIntegrationUrl(patch.icsUrl, 'ics');
    } catch (error) {
      throw new AccountError(error instanceof Error ? error.message : 'Некорректная ссылка на календарь', 400);
    }
  }
  if (typeof patch.telegramChatId === 'string') {
    // Валидацию формата делает роут (zod); здесь только нормализация. Пустая
    // строка — явный сброс на общий чат студии, а не «не трогать».
    account.telegramChatId = patch.telegramChatId.trim().slice(0, 64);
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
}

/* -------------------------------------------------------------------------- */
/* Supabase-стор                                                              */
/* -------------------------------------------------------------------------- */

interface SupabaseAccountRow {
  id: string;
  email: string;
  clinic_name: string | null;
  domain: string | null;
  api_key: string;
  knowledge: string | null;
  plan: string | null;
  /**
   * Миграция 054. Колонка nullable: пустое значение означает «сегмент не
   * задан», и код выводит его из тарифа. Поле необязательное, чтобы деплой не
   * требовал выполненной миграции.
   */
  dashboard_tier?: string | null;
  /**
   * Миграция 069. Явно заданный уровень интеллекта. Колонка необязательная:
   * деплой не должен требовать выполнения миграции.
   */
  intelligence_level?: string | null;
  /**
   * Миграция 071. Срок действия аддона. Пусто — бессрочно. Необязательное
   * поле: код читает его, но запись идёт отдельной ручкой, поэтому деплой не
   * требует выполненной миграции.
   */
  intelligence_expires_at?: string | null;
  created_at: string;
  onboarding: unknown;
  widget_enabled: boolean | null;
  widget: unknown;
  webhook_url: string | null;
  ics_url: string | null;
  /** Миграция 077. Необязательное поле: деплой не требует выполненной миграции. */
  telegram_chat_id?: string | null;
  password_hash: string;
  password_salt: string;
  /** Миграция 018. У записей, прочитанных до неё, полей нет — undefined. */
  blocked?: boolean | null;
  blocked_reason?: string | null;
  blocked_at?: string | null;
  plan_started_at?: string | null;
  plan_expires_at?: string | null;
  /**
   * Миграция 022. Колонка необязательная: код читает её, но не пишет, поэтому
   * деплой не требует выполненной миграции, а регистрация не сломается на схеме
   * без этой колонки. Роль администратора ставится SQL-ом (см. миграцию).
   */
  role?: string | null;
}

interface SupabaseChatLogRow {
  id: string;
  client_id: string;
  dialog_id: string;
  role: 'user' | 'assistant';
  message: string;
  created_at: string;
}

function supabaseClientOrThrow() {
  const client = serviceClient();
  if (!client) throw new AccountError('Supabase не настроен', 503);
  return client;
}

function accountFromSupabase(row: SupabaseAccountRow): StoredAccount {
  const clinicName = (row.clinic_name || '').slice(0, 120);
  const knowledge = row.knowledge || '';
  const account: StoredAccount = {
    id: row.id,
    email: row.email,
    clinicName,
    domain: row.domain || '',
    apiKey: row.api_key,
    knowledge,
    plan: normalizePlan(row.plan),
    dashboardTier: dashboardTierOf(row.dashboard_tier, normalizePlan(row.plan)),
    // Сырое значение храним отдельно: `publicAccount` разрешит его в действующий
    // уровень с учётом сегмента, но админке нужно видеть и «что задано».
    intelligenceLevelPurchased: isIntelligenceLevel(row.intelligence_level)
      ? row.intelligence_level
      : null,
    intelligenceExpiresAt: row.intelligence_expires_at ?? null,
    createdAt: row.created_at,
    onboarding: normalizeOnboarding(row.onboarding, { clinicName, knowledge }),
    widgetEnabled: row.widget_enabled !== false,
    widget: widgetAppearanceOf(row.widget as WidgetPatch | null, clinicName),
    webhookUrl: row.webhook_url || '',
    icsUrl: row.ics_url || '',
    telegramChatId: row.telegram_chat_id || '',
    blocked: row.blocked === true,
    blockedReason: row.blocked_reason || '',
    blockedAt: row.blocked_at || null,
    planStartedAt: row.plan_started_at || null,
    planExpiresAt: row.plan_expires_at || null,
    role: row.role === 'admin' ? 'admin' : 'user',
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
  };
  return account;
}

function accountToSupabase(account: StoredAccount) {
  // `role` здесь сознательно не пишется: колонка появляется миграцией 022, а
  // деплой не должен требовать её выполнения. Новая запись получает default
  // 'user'; администратора назначают SQL-ом из миграции.
  //
  // `dashboard_tier` (054) — то же правило: сегмент меняет только
  // `setDashboardTier`, иначе INSERT упал бы на базе без колонки.
  return {
    id: account.id,
    email: account.email,
    clinic_name: account.clinicName,
    domain: account.domain,
    api_key: account.apiKey,
    knowledge: account.knowledge,
    created_at: account.createdAt,
    onboarding: account.onboarding,
    widget_enabled: account.widgetEnabled,
    widget: account.widget,
    webhook_url: account.webhookUrl,
    ics_url: account.icsUrl,
    blocked: account.blocked === true,
    blocked_reason: account.blockedReason || null,
    blocked_at: account.blockedAt ?? null,
    password_hash: account.passwordHash,
    password_salt: account.passwordSalt,
  };
}

async function supabaseAccountBy(
  column: 'id' | 'email' | 'api_key',
  value: string,
): Promise<StoredAccount | null> {
  const { data, error } = await supabaseClientOrThrow()
    .from('accounts')
    .select('*')
    .eq(column, value)
    .maybeSingle();

  if (error) {
    throw new AccountError('Не удалось прочитать аккаунт из Supabase', 500);
  }
  return data ? accountFromSupabase(data as SupabaseAccountRow) : null;
}

async function insertSupabaseAccount(account: StoredAccount): Promise<void> {
  const { error } = await supabaseClientOrThrow().from('accounts').insert(accountToSupabase(account));
  if (error) {
    if (error.code === '23505') {
      throw new AccountError('Аккаунт с таким email уже есть — войдите', 409);
    }
    throw new AccountError('Не удалось сохранить аккаунт в Supabase', 500);
  }
}

async function insertSupabaseSession(token: string, accountId: string): Promise<void> {
  const { error } = await supabaseClientOrThrow()
    .from('account_sessions')
    .insert({ token, account_id: accountId, created_at: new Date().toISOString() });
  if (error) throw new AccountError('Не удалось создать сессию', 500);
}

function chatLogToSupabase(entry: ChatLogEntry) {
  return {
    id: entry.id,
    client_id: entry.clientId,
    dialog_id: entry.dialogId,
    role: entry.role,
    message: entry.message,
    created_at: entry.createdAt,
  };
}

async function insertSupabaseChatLogs(entries: ChatLogEntry[]): Promise<void> {
  if (!entries.length) return;

  // Пачками: один диалог может добавить несколько сообщений, а лимит
  // PostgREST на тело запроса не стоит проверять на живом чате.
  for (let index = 0; index < entries.length; index += 200) {
    const chunk = entries.slice(index, index + 200);
    const { error } = await supabaseClientOrThrow()
      .from('account_chat_logs')
      .upsert(chunk.map(chatLogToSupabase), { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
}

let seedPromise: Promise<void> | null = null;

/**
 * Первый запуск после миграции: переносит локальные аккаунты и журнал в
 * Supabase. Работает только при пустой таблице accounts — повторный запуск
 * ничего не дублирует.
 */
async function seedSupabaseFromFileOnce(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const client = supabaseClientOrThrow();
      const { count, error } = await client.from('accounts').select('id', { count: 'exact', head: true });
      if (error) throw new Error(error.message);
      if ((count ?? 0) > 0) return;

      const file = readStore();
      if (file.accounts.length === 0) return;

      const { error: accountsError } = await client
        .from('accounts')
        .upsert(file.accounts.map(accountToSupabase), { onConflict: 'id', ignoreDuplicates: true });
      if (accountsError) throw new Error(accountsError.message);

      const sessions = Object.entries(file.sessions).map(([token, session]) => ({
        token,
        account_id: session.accountId,
        created_at: session.createdAt,
      }));
      if (sessions.length > 0) {
        await client.from('account_sessions').upsert(sessions, { onConflict: 'token', ignoreDuplicates: true });
      }

      await insertSupabaseChatLogs(file.chatLogs);
      console.info(
        `[accounts] seeded Supabase from file: ${file.accounts.length} accounts, ${file.chatLogs.length} logs`,
      );
    } catch (error) {
      // Не блокируем вход: файловый fallback ещё работает. В логе — причина,
      // чтобы миграцию можно было починить и повторить без рестарта.
      console.warn(
        '[accounts] Supabase seed failed:',
        error instanceof Error ? error.message : error,
        '— проверьте, выполнена ли миграция 003_admin_core.sql',
      );
      seedPromise = null;
    }
  })();

  return seedPromise;
}

async function getSupabase(): Promise<boolean> {
  if (!(await isSupabaseReady())) return false;
  await seedSupabaseFromFileOnce();
  return true;
}

async function seedDemoLogsSupabase(accountId: string): Promise<void> {
  const client = supabaseClientOrThrow();
  const { count, error } = await client
    .from('account_chat_logs')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', accountId);
  if (error) throw new AccountError('Не удалось проверить журнал демо-аккаунта', 500);
  if ((count ?? 0) > 0) return;

  await insertSupabaseChatLogs(demoChatLogs(accountId));
}

async function supabaseLogsFor(clientId: string, limit: number): Promise<ChatLogEntry[]> {
  const { data, error } = await supabaseClientOrThrow()
    .from('account_chat_logs')
    .select('id, client_id, dialog_id, role, message, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new AccountError('Не удалось прочитать журнал диалогов', 500);

  return (data as SupabaseChatLogRow[]).reverse().map((row) => ({
    id: row.id,
    clientId: row.client_id,
    dialogId: row.dialog_id,
    role: row.role,
    message: row.message,
    createdAt: row.created_at,
  }));
}

async function listSupabaseAdmins(): Promise<AdminAccountRow[]> {
  const client = supabaseClientOrThrow();
  const [accountsResult, logsResult, subsResult] = await Promise.all([
    client.from('accounts').select('*').order('created_at', { ascending: false }),
    client.from('account_chat_logs').select('client_id, dialog_id'),
    // Живой период OS: после 105 тариф в админке берётся отсюда, а не из
    // удалённой `accounts.plan`. Ошибку не роняем — таблица клиентов важнее.
    client
      .from('subscriptions')
      .select('account_id, status, period_end')
      .in('status', ['trial', 'active', 'past_due']),
  ]);

  if (accountsResult.error) throw new AccountError('Не удалось прочитать клиентов', 500);

  const dialogsByClient: Record<string, Set<string>> = {};
  for (const row of (logsResult.data || []) as { client_id: string; dialog_id: string }[]) {
    if (!dialogsByClient[row.client_id]) dialogsByClient[row.client_id] = new Set<string>();
    dialogsByClient[row.client_id].add(row.dialog_id);
  }

  const osByAccount: Record<
    string,
    { status: NonNullable<AdminAccountRow['osStatus']>; periodEnd: string | null }
  > = {};
  if (subsResult.error) {
    console.warn('[accounts] subscriptions read failed:', subsResult.error.message);
  } else {
    for (const row of (subsResult.data || []) as {
      account_id: string;
      status: string;
      period_end: string | null;
    }[]) {
      if (row.status !== 'trial' && row.status !== 'active' && row.status !== 'past_due') continue;
      const previous = osByAccount[row.account_id];
      if (!previous || (row.period_end ?? '') > (previous.periodEnd ?? '')) {
        osByAccount[row.account_id] = { status: row.status, periodEnd: row.period_end ?? null };
      }
    }
  }

  return ((accountsResult.data || []) as SupabaseAccountRow[]).map((row) => {
    const account = accountFromSupabase(row);
    const os = osByAccount[account.id];
    return adminRowOf(
      account,
      dialogsByClient[account.id]?.size ?? 0,
      os?.status ?? null,
      os?.periodEnd ?? null,
    );
  });
}

/* -------------------------------------------------------------------------- */
/* Демо-кабинет                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Демо-аккаунт для кнопки «Войти в демо-кабинет».
 *
 * На пустом Render аккаунт восстанавливается сам при входе, а не заводится
 * скриптом: кнопка на витрине должна открывать кабинет с данными.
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
    blocked: false,
    blockedReason: '',
    blockedAt: null,
    planStartedAt: null,
    planExpiresAt: null,
    widget: widgetAppearanceOf({ quickReplies: DEMO_QUICK_REPLIES }, DEMO_CLINIC_NAME),
    webhookUrl: '',
    icsUrl: '',
    passwordHash: hashPassword(DEMO_PASSWORD, salt),
    passwordSalt: salt,
  };
}

/**
 * Журнал демо-компании в файловом сторе. Пишется только когда у аккаунта нет ни
 * одной записи: иначе каждый вход добавлял бы дубли диалогов.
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

/** Демо-аккаунт по требованию: создаёт его, если стора нет или он пуст. */
export async function ensureDemoAccount(): Promise<Account> {
  if (await getSupabase()) {
    let account = await supabaseAccountBy('email', DEMO_EMAIL);
    if (!account) {
      account = demoAccount();
      await insertSupabaseAccount(account);
    }
    await ensureDemoTrial(account.id);
    await seedDemoLogsSupabase(account.id);
    return publicAccount(account);
  }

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

/**
 * Демо-кабинет должен открываться сразу: без trial RPC `account_access_snapshot`
 * отдаёт `state=none`, и витрина продукта показывает «Подписка не активна».
 * `grant_os_trial` идемпотентен — живой период не перезапускается, поэтому
 * вызов безопасен на каждом входе. Ошибку не роняем в логин: демо остаётся
 * доступным, а причина уходит в лог.
 */
async function ensureDemoTrial(accountId: string): Promise<void> {
  try {
    await grantTrial(accountId);
  } catch (error) {
    console.warn(
      '[accounts] demo trial failed:',
      error instanceof Error ? error.message : error,
    );
  }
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
    blocked: false,
    blockedReason: '',
    blockedAt: null,
    planStartedAt: null,
    planExpiresAt: null,
    widget: widgetAppearanceOf(undefined, clinicName),
    webhookUrl: '',
    icsUrl: '',
    passwordHash: hashPassword(password, salt),
    passwordSalt: salt,
  };

  if (await getSupabase()) {
    const existing = await supabaseAccountBy('email', email);
    if (existing) throw new AccountError('Аккаунт с таким email уже есть — войдите', 409);

    await insertSupabaseAccount(account);
    const token = newToken();
    await insertSupabaseSession(token, account.id);
    return { token, account: publicAccount(account) };
  }

  return mutate((store) => {
    if (store.accounts.some((item) => item.email === email)) {
      throw new AccountError('Аккаунт с таким email уже есть — войдите', 409);
    }

    store.accounts.push(account);
    pruneLogs(store);

    const token = newToken();
    store.sessions[token] = { accountId: account.id, createdAt: new Date().toISOString() };

    return { token, account: publicAccount(account) };
  });
}

/** Вход по email и паролю. */
export async function loginAccount(email: string, password: string): Promise<{ token: string; account: Account }> {
  const normalized = normalizeEmail(email);

  if (await getSupabase()) {
    let account = await supabaseAccountBy('email', normalized);

    // Демо-вход не зависит от состояния базы: если демо ещё не заводили,
    // аккаунт создаётся на месте. Только при верном пароле.
    if (!account && normalized === DEMO_EMAIL && password === DEMO_PASSWORD) {
      account = demoAccount();
      await insertSupabaseAccount(account);
      await seedDemoLogsSupabase(account.id);
    }

    if (!account || !verifyPassword(password, account)) {
      throw new AccountError('Неверный email или пароль', 401);
    }

    // Демо-вход всегда оставляет за собой живой trial: иначе витрина кабинета
    // выглядит пустой (state=none), даже если аккаунт создан давно.
    if (normalized === DEMO_EMAIL) await ensureDemoTrial(account.id);

    const token = newToken();
    await insertSupabaseSession(token, account.id);
    return { token, account: publicAccount(account) };
  }

  return mutate((store) => {
    let account = store.accounts.find((item) => item.email === normalized);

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

/**
 * Срок жизни сессии. 30 дней: клиент не должен логиниться каждую неделю, но
 * вечный токен — это утечка навсегда (P1 из аудита: TTL не было вовсе).
 * Просроченная сессия удаляется и требует нового входа.
 */
const SESSION_TTL_DAYS = 30;
const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

/** Время создания сессии ещё в пределах TTL. */
function isSessionFresh(createdAt: string | null | undefined, now = Date.now()): boolean {
  if (!createdAt) return false;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return false;
  return created + SESSION_TTL_MS > now;
}

/** Аккаунт по токену сессии. null — токен неизвестен (вышли, рестарт, чужой токен). */
export async function accountByToken(token: string | null): Promise<Account | null> {
  if (!token) return null;

  if (await getSupabase()) {
    const client = supabaseClientOrThrow();
    const { data: session, error: sessionError } = await client
      .from('account_sessions')
      .select('account_id, created_at')
      .eq('token', token)
      .maybeSingle();
    if (sessionError) throw new AccountError('Не удалось проверить сессию', 500);
    if (!session) return null;

    const createdAt = (session as { created_at?: string | null }).created_at ?? null;
    if (!isSessionFresh(createdAt)) {
      // Просроченную сессию вычищаем: иначе строка живёт вечно и токен
      // остаётся валидным для любого, кто его подсмотрел.
      await client.from('account_sessions').delete().eq('token', token);
      return null;
    }

    const account = await supabaseAccountBy('id', (session as { account_id: string }).account_id);
    return account ? publicAccount(account) : null;
  }

  const store = readStore();
  const session = store.sessions[token];
  if (!session) return null;

  if (!isSessionFresh(session.createdAt)) {
    await mutate((current) => {
      delete current.sessions[token];
    });
    return null;
  }

  const account = store.accounts.find((item) => item.id === session.accountId);
  return account ? publicAccount(account) : null;
}

export async function logoutAccount(token: string | null): Promise<void> {
  if (!token) return;

  if (await getSupabase()) {
    const { error } = await supabaseClientOrThrow().from('account_sessions').delete().eq('token', token);
    if (error) throw new AccountError('Не удалось завершить сессию', 500);
    return;
  }

  await mutate((store) => {
    delete store.sessions[token];
  });
}

/** Аккаунт по id — нужен админским действиям (смена тарифа). */
export async function accountById(accountId: string): Promise<Account | null> {
  if (await getSupabase()) {
    const account = await supabaseAccountBy('id', accountId);
    return account ? publicAccount(account) : null;
  }

  const account = readStore().accounts.find((item) => item.id === accountId);
  return account ? publicAccount(account) : null;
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
  /** Исходящий вебхук заявок; пустая строка выключает. */
  webhookUrl?: string;
  /** Ссылка на ICS-календарь; пустая строка выключает чтение занятости. */
  icsUrl?: string;
  /** Telegram-чат клиента для заявок и HITL; пустая строка — общий чат студии. */
  telegramChatId?: string;
  onboarding?: Partial<Account['onboarding']>;
}

/** Обновление профиля из онбординга и настроек кабинета. */
export async function updateAccount(accountId: string, patch: AccountPatch): Promise<Account> {
  if (await getSupabase()) {
    const account = await supabaseAccountBy('id', accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);

    applyAccountPatch(account, patch);

    const { data, error } = await supabaseClientOrThrow()
      .from('accounts')
      .update({
        clinic_name: account.clinicName,
        domain: account.domain,
        knowledge: account.knowledge,
        widget_enabled: account.widgetEnabled,
        widget: account.widget,
        webhook_url: account.webhookUrl,
        ics_url: account.icsUrl,
        // Миграция 077: колонка появляется отдельным SQL. Деплой после неё.
        telegram_chat_id: account.telegramChatId || null,
        onboarding: account.onboarding,
      })
      .eq('id', accountId)
      .select('*')
      .maybeSingle();

    if (error || !data) throw new AccountError('Не удалось сохранить настройки', 500);
    return publicAccount(accountFromSupabase(data as SupabaseAccountRow));
  }

  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);

    applyAccountPatch(account, patch);
    return publicAccount(account);
  });
}

/**
 * Смена тарифа из админки. Отдельная функция, а не AccountPatch: это
 * привилегированное действие, и случайно передать plan из клиентского PATCH
 * нельзя.
 */
export interface PlanActivation {
  /** Начало оплаченного периода (ISO). */
  startedAt: string;
  /** Оплачено до (ISO) или null — срок не задан. */
  expiresAt: string | null;
}

export async function updateAccountPlan(
  accountId: string,
  plan: AccountPlan,
  activation?: PlanActivation,
): Promise<Account> {
  // Срок подписки пишется тем же UPDATE, что и тариф. Две отдельные записи
  // означали бы окно, в котором план уже платный, а срока ещё нет — и админка
  // успела бы показать клиента «оплаченным навсегда».
  const lifecycle = activation
    ? { plan_started_at: activation.startedAt, plan_expires_at: activation.expiresAt }
    : {};

  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('accounts')
      .update({ plan, ...lifecycle })
      .eq('id', accountId)
      .select('*')
      .maybeSingle();
    if (error || !data) throw new AccountError('Не удалось обновить тариф', 500);
    return publicAccount(accountFromSupabase(data as SupabaseAccountRow));
  }

  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);
    account.plan = plan;
    if (activation) {
      account.planStartedAt = activation.startedAt;
      account.planExpiresAt = activation.expiresAt;
    }
    return publicAccount(account);
  });
}

/**
 * Смена сегмента кабинета (SMB / Mid-Market / Enterprise).
 *
 * Отдельно от `updateAccountPlan`: тариф — это деньги, сегмент — это то, какой
 * продукт клиент купил. Смешивать их в одном PATCH значило бы разрешить
 * клиентскому кабинету менять себе консоль. Колонка появилась миграцией 054;
 * без неё функция честно отвечает 503, а не молча врёт.
 */
export async function setDashboardTier(accountId: string, tier: DashboardTier): Promise<Account> {
  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('accounts')
      .update({ dashboard_tier: tier })
      .eq('id', accountId)
      .select('*')
      .maybeSingle();

    if (error) {
      if (/dashboard_tier|column .* does not exist|schema cache/i.test(error.message)) {
        throw new AccountError('Сегмент кабинета недоступен: примените миграцию 054', 503);
      }
      throw new AccountError('Не удалось обновить сегмент кабинета', 500);
    }
    if (!data) throw new AccountError('Аккаунт не найден', 404);

    return publicAccount(accountFromSupabase(data as SupabaseAccountRow));
  }

  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);
    account.dashboardTier = tier;
    return publicAccount(account);
  });
}

/**
 * Смена уровня интеллекта (Standard / Mindful / Super Smart).
 *
 * Отдельно от `setDashboardTier` и `updateAccountPlan`: тариф — деньги, сегмент —
 * опыт кабинета, уровень — глубина анализа. `level = null` снимает настройку и
 * возвращает уровень, выведенный из сегмента. Колонка появилась миграцией 069;
 * без неё функция честно отвечает 503, а не молча врёт.
 *
 * Срока действия в Phase A не было; Phase B добавила его отдельной колонкой
 * (миграция 071). `expiresAt = null` — бессрочно; `level = null` снимает и
 * уровень, и срок.
 */
export async function setIntelligenceLevel(
  accountId: string,
  level: IntelligenceLevel | null,
  expiresAt: string | null = null,
): Promise<Account> {
  const patch = {
    intelligence_level: level,
    intelligence_expires_at: level === null ? null : expiresAt,
  };

  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('accounts')
      .update(patch)
      .eq('id', accountId)
      .select('*')
      .maybeSingle();

    if (error) {
      if (/intelligence_(level|expires_at)|column .* does not exist|schema cache/i.test(error.message)) {
        throw new AccountError('Уровень интеллекта недоступен: примените миграции 069 и 071', 503);
      }
      throw new AccountError('Не удалось обновить уровень интеллекта', 500);
    }
    if (!data) throw new AccountError('Аккаунт не найден', 404);

    return publicAccount(accountFromSupabase(data as SupabaseAccountRow));
  }

  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);
    account.intelligenceLevelPurchased = level;
    account.intelligenceExpiresAt = level === null ? null : expiresAt;
    // Действующий уровень пересчитает `publicAccount`; здесь дублируем, чтобы
    // запись в файловом сторе читалась одинаково старым и новым кодом.
    account.intelligenceLevel = intelligenceLevelOf(
      level,
      dashboardTierOf(account.dashboardTier, account.plan),
      account.intelligenceExpiresAt,
    );
    return publicAccount(account);
  });
}

/**
 * Административная блокировка.
 *
 * Отдельная функция, а не AccountPatch: `widgetEnabled` — выключатель самого
 * клиента, и смешивать его с мерой администратора нельзя. Клиент может снять
 * свою галочку, но не чужую блокировку; причина хранится рядом, потому что
 * «заблокирован» без причины клиенту ничего не объясняет.
 */
export async function setAccountBlocked(
  accountId: string,
  blocked: boolean,
  reason = '',
): Promise<Account> {
  const cleanReason = blocked ? reason.trim().slice(0, 300) : '';
  const blockedAt = blocked ? new Date().toISOString() : null;

  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('accounts')
      .update({
        blocked,
        blocked_reason: cleanReason || null,
        blocked_at: blockedAt,
      })
      .eq('id', accountId)
      .select('*')
      .maybeSingle();
    if (error || !data) throw new AccountError('Не удалось изменить блокировку', 500);
    return publicAccount(accountFromSupabase(data as SupabaseAccountRow));
  }

  return mutate((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError('Аккаунт не найден', 404);
    account.blocked = blocked;
    account.blockedReason = cleanReason;
    account.blockedAt = blockedAt;
    return publicAccount(account);
  });
}

/**
 * Новый ключ. Старый перестаёт работать сразу: скрипт на сайте компании
 * отвалится, пока владелец не вставит новый — поэтому в кабинете это действие
 * подтверждается.
 */
export async function rotateApiKey(accountId: string): Promise<Account> {
  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('accounts')
      .update({ api_key: generateApiKey() })
      .eq('id', accountId)
      .select('*')
      .maybeSingle();
    if (error || !data) throw new AccountError('Не удалось обновить ключ', 500);
    return publicAccount(accountFromSupabase(data as SupabaseAccountRow));
  }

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
export async function accountByApiKey(apiKey: string): Promise<Account | null> {
  if (!apiKey || !isSelfServeKey(apiKey)) return null;

  if (await getSupabase()) {
    const account = await supabaseAccountBy('api_key', apiKey);
    return account ? publicAccount(account) : null;
  }

  const store = readStore();
  const account = store.accounts.find((item) => item.apiKey === apiKey);
  return account ? publicAccount(account) : null;
}

export async function logsFor(clientId: string, limit = MAX_LOGS_PER_CLIENT): Promise<ChatLogEntry[]> {
  if (await getSupabase()) {
    return supabaseLogsFor(clientId, limit);
  }

  return readStore()
    .chatLogs.filter((entry) => entry.clientId === clientId)
    .slice(-limit);
}

/** Расход лимита: уникальные диалоги в журнале. */
const OS_DIALOG_LIMIT = 1_000_000;

/**
 * Есть ли у аккаунта живой период Agent OS.
 *
 * После Большого взрыва `accounts.plan` удалён: единственный источник
 * «оплачен/на триале» — `subscriptions`. Ошибку чтения трактуем как «нет
 * подписки»: это консервативно и не разблокирует лимит случайно.
 */
async function hasLiveOsSubscription(accountId: string): Promise<boolean> {
  try {
    const subscription = await getSubscription(accountId);
    return isSubscriptionLive(subscription);
  } catch (error) {
    console.warn(
      '[accounts] subscription read failed:',
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

export async function usageFor(
  account: Pick<Account, 'id' | 'plan'> & { planExpiresAt?: string | null },
): Promise<AccountUsage> {
  const logs = await logsFor(account.id);
  const liveOs = await hasLiveOsSubscription(account.id);

  if (liveOs) {
    // Оплаченный Agent OS не должен упираться в лимит бесплатных диалогов:
    // лимит — это 1000 кредитов на запуск агентов, а не число ответов виджета.
    const usage = usageOf(logs, 'growth', OS_DIALOG_LIMIT);
    return {
      ...usage,
      limit: OS_DIALOG_LIMIT,
      remaining: Math.max(OS_DIALOG_LIMIT - usage.used, 0),
      exhausted: false,
    };
  }

  // Просроченный платный тариф = бесплатный лимит: срок подписки проверялся
  // только в админке, а `usageOf` для paid возвращал Infinity (P0-05).
  const plan = billingPlanOf(account.plan, account.planExpiresAt ?? null);
  return usageOf(logs, plan, FREE_DIALOGS);
}

/**
 * Журнал диалогов в форме, удобной для агрегации метрик.
 *
 * Отдельно от `logsFor`: тому нужен хвост одного клиента, а аналитике — все
 * пары client+dialog за период, чтобы посчитать уникальные диалоги и дневной
 * график. Строки `account_chat_logs` не содержат PII сообщений, только ids.
 */
export interface AccountLogAnalyticsRow {
  clientId: string;
  dialogId: string;
  createdAt: string;
}

export async function listAccountLogsForAnalytics(sinceIso?: string): Promise<AccountLogAnalyticsRow[]> {
  if (await getSupabase()) {
    const client = supabaseClientOrThrow();
    const base = client.from('account_chat_logs').select('client_id, dialog_id, created_at');
    const filtered = sinceIso ? base.gte('created_at', sinceIso) : base;

    const { data, error } = await filtered
      .order('created_at', { ascending: false })
      .limit(10_000);
    if (error) {
      console.warn('[accounts] analytics log read failed:', error.message);
      return [];
    }

    return ((data || []) as { client_id: string; dialog_id: string; created_at: string }[])
      .map((row) => ({
        clientId: row.client_id,
        dialogId: row.dialog_id,
        createdAt: row.created_at,
      }))
      .reverse();
  }

  const since = sinceIso ? Date.parse(sinceIso) : Number.NEGATIVE_INFINITY;
  return readStore()
    .chatLogs.filter((entry) => Date.parse(entry.createdAt) >= since)
    .map((entry) => ({ clientId: entry.clientId, dialogId: entry.dialogId, createdAt: entry.createdAt }));
}

/**
 * Свежие строки журнала для экрана «Диалоги».
 *
 * Отличается от `listAccountLogsForAnalytics`: тому нужны только пары
 * client+dialog для агрегации, а экрану — сами сообщения. Слияние с аккаунтами
 * делает роут: этому модулю незачем знать про админские DTO.
 */
export type RecentChatLogRow = ChatLogEntry;

export async function listRecentChatLogs(limit = 400): Promise<RecentChatLogRow[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 2000);

  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('account_chat_logs')
      .select('id, client_id, dialog_id, role, message, created_at')
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) {
      console.warn('[accounts] recent log read failed:', error.message);
      return [];
    }

    return ((data || []) as SupabaseChatLogRow[]).map((row) => ({
      id: row.id,
      clientId: row.client_id,
      dialogId: row.dialog_id,
      role: row.role,
      message: row.message,
      createdAt: row.created_at,
    }));
  }

  return readStore().chatLogs.slice(-safeLimit).reverse();
}

/**
 * Все Telegram-чаты клиентов — для allowlist вебхука менеджера.
 *
 * Вебхук принимает ответ менеджера только из «своих» чатов. Пока клиентские
 * аккаунты жили без своего chat ID, достаточно было env и пилотов; теперь
 * список пополняется аккаунтами. Никогда не бросает: без миграции 077 или без
 * Supabase возвращает пустой список, и вебхук продолжает работать на env/пилотах.
 */
export async function listAccountTelegramChats(): Promise<string[]> {
  if (await getSupabase()) {
    try {
      const { data, error } = await supabaseClientOrThrow()
        .from('accounts')
        .select('telegram_chat_id')
        .not('telegram_chat_id', 'is', null);
      if (error) {
        console.warn('[accounts] telegram chat list failed:', error.message);
        return [];
      }
      const chats = ((data || []) as { telegram_chat_id: string | null }[])
        .map((row) => (row.telegram_chat_id || '').trim())
        .filter((chat) => chat.length > 0);
      return Array.from(new Set(chats));
    } catch (error) {
      console.warn(
        '[accounts] telegram chat list failed:',
        error instanceof Error ? error.message : error,
      );
      return [];
    }
  }

  const chats = readStore().accounts
    .map((account) => (account.telegramChatId || '').trim())
    .filter((chat) => chat.length > 0);
  return Array.from(new Set(chats));
}

/** Срез стора для админки: все аккаунты без паролей/солей/ключей. */
export async function listAccountsForAdmin(): Promise<AdminAccountRow[]> {
  if (await getSupabase()) {
    return listSupabaseAdmins();
  }

  const store = readStore();

  const dialogsByClient: Record<string, Set<string>> = {};
  for (const entry of store.chatLogs) {
    if (!dialogsByClient[entry.clientId]) dialogsByClient[entry.clientId] = new Set<string>();
    dialogsByClient[entry.clientId].add(entry.dialogId);
  }

  return store.accounts
    .map((account) => adminRowOf(account, dialogsByClient[account.id]?.size ?? 0))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Запись обмена в журнал диалогов. Не роняет ответ, если хранилище недоступно:
 * потерять строку лога неприятно, но молчание консьержа — хуже.
 */
export async function appendChatLogs(
  clientId: string,
  dialogId: string,
  entries: { role: 'user' | 'assistant'; message: string }[],
): Promise<void> {
  if (!entries.length) return;

  const logs: ChatLogEntry[] = entries.map((entry) => ({
    id: randomUUID(),
    clientId,
    dialogId: dialogId.slice(0, 120),
    role: entry.role,
    // Тот же предел, что у сообщения в виджете: журнал не должен расти
    // от одного длинного запроса.
    message: entry.message.slice(0, 2000),
    createdAt: new Date().toISOString(),
  }));

  if (await getSupabase()) {
    try {
      await insertSupabaseChatLogs(logs);
    } catch (error) {
      console.error('[accounts] Supabase chat log write failed:', error instanceof Error ? error.message : error);
    }
    return;
  }

  await mutate((store) => {
    store.chatLogs.push(...logs);
    pruneLogs(store);
  }).catch((error: unknown) => {
    console.error('[accounts] chat log write failed:', error instanceof Error ? error.message : error);
  });
}

/** Сколько диалогов уже было у клиента — для проверки лимита до ответа модели. */
export async function dialogsUsed(clientId: string): Promise<number> {
  return countDialogs(await logsFor(clientId));
}

/* -------------------------------------------------------------------------- */
/* Файловый fallback: обрезка журнала                                         */
/* -------------------------------------------------------------------------- */

/**
 * Хвост журнала: старые записи удаляются, чтобы файл не рос бесконечно.
 * Лимит считается по уникальным dialogId, поэтому обрезка «с головы» может
 * занизить счётчик — для fallback-стора это осознанный компромисс.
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

