import { FREE_TRIAL_MESSAGES } from '@/data/agent-packages';
import type { WidgetAppearance } from '../widget-config';

/**
 * Общая модель self-serve аккаунта клиента (Mini-SaaS).
 *
 * Модуль изоморфный: его импортируют и клиентиские страницы (`/register`,
 * `/dashboard`), и серверные роуты (`/api/account/*`, `/api/widget/*`).
 * Поэтому здесь нет ни `fs`, ни `localStorage` — только типы и чистые функции,
 * которые легко покрыть тестом (tests/accounts.test.mts).
 *
 * Лимит бесплатных диалогов берётся из тарифа «Старт» (data/agent-packages.ts),
 * а не пишется числом: промо-блок на сайте, кабинет и API обязаны показывать
 * одну и ту же цифру, иначе при первом изменении тарифа они разъедутся.
 */

/** Сколько диалогов даётся бесплатно после регистрации (200). */
export const FREE_DIALOGS = FREE_TRIAL_MESSAGES;

/** Префикс боевого ключа. Такой же, как у пилотных клиентов в docs/onboarding-client.md. */
export const API_KEY_PREFIX = 'sk_live_';

/** Длина случайной части ключа. 32 символа base36 — ~165 бит энтропии. */
export const API_KEY_RANDOM_LENGTH = 32;

const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export type AccountPlan = 'free' | 'start' | 'growth' | 'enterprise';

/**
 * Глубина анализа агентов (миграция 069).
 *
 *   • standard    — короткий разбор: одна конкретная боль;
 *   • mindful     — детальный разбор: визуальный аудит сайта;
 *   • super-smart — глубокий разбор: конкуренты и цепочка follow-up.
 *
 * Идентификаторы короткие и стабильные: они живут в БД, API и ключах фич. Подписи
 * для интерфейса — в словарях, а не здесь.
 */
export type IntelligenceLevel = 'standard' | 'mindful' | 'super-smart';

export const INTELLIGENCE_LEVELS: readonly IntelligenceLevel[] = [
  'standard',
  'mindful',
  'super-smart',
];

/** Уровень по умолчанию: SMB-кабинет и аккаунты без оплаченного аддона. */
export const DEFAULT_INTELLIGENCE_LEVEL: IntelligenceLevel = 'standard';

/** Валидатор для серверных входов, SQL-строк и JSONB: чужое значение — не уровень. */
export function isIntelligenceLevel(value: unknown): value is IntelligenceLevel {
  return value === 'standard' || value === 'mindful' || value === 'super-smart';
}

/**
 * Сегмент кабинета. Это ось **опыта**, а не оплаты: SMB-клиент видит
 * операционные вкладки, Mid-Market — агентов и одобрения, Enterprise — ещё и
 * контроль контура. Хранится в `accounts.dashboard_tier` (миграция 054),
 * пустое значение выводится из тарифа.
 */
export type DashboardTier = 'smb' | 'mid' | 'enterprise';

export const DASHBOARD_TIERS: readonly DashboardTier[] = ['smb', 'mid', 'enterprise'];

/**
 * Enterprise-тариф — единственный, который включает Control Plane.
 *
 * Оставлено для обратной совместимости: тариф и сегмент больше не одно и то
 * же, режим кабинета читает `dashboardTierOf`. `unknown` в аргументе — на
 * случай старых записей и мок-стора: любой чужой тариф трактуется как SMB.
 */
export function isEnterprisePlan(plan: AccountPlan | string | null | undefined): boolean {
  return plan === 'enterprise';
}

/** Валидатор для серверных входов (админка, SQL-строки): чужое значение — не сегмент. */
export function isDashboardTier(value: unknown): value is DashboardTier {
  return value === 'smb' || value === 'mid' || value === 'enterprise';
}

/**
 * Сегмент кабинета: явная колонка важнее тарифа.
 *
 * Пустая/неизвестная колонка — не ошибка: записи до миграции 054 и файловый
 * стор её не имеют. Тогда работает прежнее правило «enterprise → enterprise,
 * остальное → SMB», поэтому деплой не требует выполнения миграции. Mid-Market
 * без явной колонки не выводится: угадывать сегмент по сумме платежа нельзя.
 */
export function dashboardTierOf(
  stored: unknown,
  plan: AccountPlan | string | null | undefined,
): DashboardTier {
  if (isDashboardTier(stored)) return stored;
  return isEnterprisePlan(plan) ? 'enterprise' : 'smb';
}

/**
 * Уровень по умолчанию для сегмента кабинета.
 *
 * `tier` уже учитывает тариф через `dashboardTierOf`, поэтому второй раз
 * разбирать `plan` нельзя: два маппинга разъехались бы. Enterprise — самый
 * глубокий, Mid — средний, SMB — базовый.
 */
export function defaultIntelligenceLevelFor(tier: DashboardTier): IntelligenceLevel {
  if (tier === 'enterprise') return 'super-smart';
  if (tier === 'mid') return 'mindful';
  return DEFAULT_INTELLIGENCE_LEVEL;
}

/**
 * Срок действия аддона истёк? `false` — срока нет или он ещё впереди.
 *
 * Битая дата считается истёкшей: платный уровень без валидного срока не должен
 * оставаться включённым навсегда из-за опечатки в админке. Пустая строка и
 * `null` — это «бессрочно», а не ошибка.
 */
export function intelligenceExpired(expiresAt: unknown, now: number = Date.now()): boolean {
  if (typeof expiresAt !== 'string' || !expiresAt.trim()) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return true;
  return parsed <= now;
}

/**
 * Действующий уровень интеллекта: явная настройка важнее сегмента.
 *
 * Порядок:
 *   1. явная колонка валидна и срок не истёк → она;
 *   2. иначе уровень по сегменту (`defaultIntelligenceLevelFor`).
 *
 * Phase B добавила срок (`intelligence_expires_at`, миграция 071): аддон можно
 * выдать на месяц и не помнить о продлении. Истёкший аддон не стирает колонку —
 * история остаётся, а действует снова сегмент. Явный уровень без срока
 * (Enterprise, ручное «бессрочно») работает как раньше.
 */
export function intelligenceLevelOf(
  stored: unknown,
  tier: DashboardTier,
  expiresAt?: unknown,
  now: number = Date.now(),
): IntelligenceLevel {
  if (!isIntelligenceLevel(stored)) return defaultIntelligenceLevelFor(tier);
  if (intelligenceExpired(expiresAt, now)) return defaultIntelligenceLevelFor(tier);
  return stored;
}

/**
 * Роль аккаунта клиента.
 *
 * `admin` даёт ссылку на /admin в меню профиля (шапка). Сама админка остаётся
 * защищённой отдельной сессией `admin_token` (lib/admin/auth.ts): роль — это
 * указатель для UI, а не пропуск в панель. Поле появилось миграцией 022;
 * у старых записей его нет — читается как `user`.
 */
export type AccountRole = 'user' | 'admin';

/**
 * Шаги онбординга. Хранятся флагами, а не номером шага: клиент может вернуться
 * и переписать название компании или базу знаний, не сбрасывая прогресс.
 */
export interface OnboardingState {
  /** Шаг 1: введено название компании. */
  clinicName: boolean;
  /** Шаг 2: загружена база знаний. */
  knowledge: boolean;
  /** Шаг 3: скрипт скопирован. */
  snippet: boolean;
}

export interface Account {
  id: string;
  email: string;
  /** Название компании из онбординга. Пусто — онбординг ещё не пройден. */
  clinicName: string;
  /** Домен сайта компании. Пусто — виджет работает с любого домена. */
  domain: string;
  /**
   * Telegram-чат клиента для заявок и ответов менеджера (миграция 077).
   *
   * Пусто — используется общий TELEGRAM_CHAT_ID студии, то есть заявка уходит
   * нам, а не клиенту. Для платного аккаунта это недопустимо, поэтому поле
   * заполняется в кабинете («Интеграции») или при онбординге.
   */
  telegramChatId?: string;
  apiKey: string;
  /** База знаний, на которую опирается виджет. */
  knowledge: string;
  plan: AccountPlan;
  /**
   * Сегмент кабинета (миграция 054). `undefined` — колонки ещё нет или клиент
   * её не заполнял: сегмент выводится из тарифа через `dashboardTierOf`.
   */
  dashboardTier?: DashboardTier;
  /**
   * Действующий уровень интеллекта (миграция 069). Резолвится `publicAccount`:
   * явная настройка важнее сегмента, но истёкший аддон (071) уступает сегменту.
   * `undefined` у старых записей — читается как Standard.
   */
  intelligenceLevel?: IntelligenceLevel;
  /**
   * Срок действия аддона (миграция 071). `null`/`undefined` — бессрочно или
   * срока нет. Истёкший срок не стирает `intelligenceLevelPurchased`: админка
   * видит, что было выдано, а кабинет — что действует сейчас.
   */
  intelligenceExpiresAt?: string | null;
  /**
   * Явно выставленный уровень из колонки, без резолва. Нужен админке, чтобы
   * показать «что задано» отдельно от «что сейчас действует». `null` — не задан,
   * уровень выведен из сегмента.
   */
  intelligenceLevelPurchased?: IntelligenceLevel | null;
  /**
   * Роль аккаунта (миграция 022). `undefined` — колонка ещё не создана или
   * запись прочитана старым стором; для UI это `user`.
   */
  role?: AccountRole;
  createdAt: string;
  onboarding: OnboardingState;
  /** Выключатель из настроек: скрипт остаётся на сайте, окно чата не рисуется. */
  widgetEnabled: boolean;
  /**
   * Административная блокировка (миграция 018). В отличие от `widgetEnabled`,
   * клиент снять её сам не может: это мера администратора против неплательщика
   * или нарушителя. Кабинет при этом работает — клиент должен видеть причину.
   */
  blocked?: boolean;
  /** Причина блокировки для клиента. Пусто — причина не указана. */
  blockedReason?: string;
  /** Когда заблокировали (ISO). null — не блокировали. */
  blockedAt?: string | null;
  /** Начало текущего оплаченного периода (ISO). null — не активировали. */
  planStartedAt?: string | null;
  /**
   * Оплачено до (ISO). null — срок неизвестен: бесплатный тариф или запись до
   * миграции 018. Правила расчёта — lib/accounts/lifecycle.ts.
   */
  planExpiresAt?: string | null;
  /**
   * White-label оформление виджета: цвета, логотип, приветствие, быстрые кнопки
   * и язык. Хранится в аккаунте, чтобы /api/widget/config отдавал его без
   * Supabase; у старых записей поля нет — publicAccount заполняет умолчание.
   */
  widget: WidgetAppearance;
  /**
   * Исходящий вебхук: при каждой новой заявке из виджета сюда уходит POST с
   * JSON `{ name, phone, date, time, service }`. Пустая строка — выключен.
   */
  webhookUrl: string;
  /**
   * Ссылка на ICS-календарь компании (Google/Apple/Outlook). По ней читается
   * занятость, чтобы бот не предлагал уже занятые слоты. Пусто — выключено.
   */
  icsUrl: string;
}

/** Запись журнала диалога. Форма повторяет таблицу `chat_logs` в Supabase. */
export interface ChatLogEntry {
  id: string;
  clientId: string;
  /** Идентификатор диалога (одна сессия посетителя = один диалог). */
  dialogId: string;
  role: 'user' | 'assistant';
  message: string;
  createdAt: string;
}

export interface AccountUsage {
  used: number;
  limit: number;
  remaining: number;
  exhausted: boolean;
  plan: AccountPlan;
}

/** Ответ `/api/account/me`: аккаунт и его расход диалогов одним запросом. */
export interface AccountSnapshot {
  account: Account;
  usage: AccountUsage;
  mode: AuthMode;
}

/**
 * Откуда взялся аккаунт. `server` — запись в файловом сторе (Node-рантайм,
 * Render, `next dev`). `mock` — localStorage: статический экспорт на GitHub
 * Pages, где серверных роутов нет, а Supabase недоступен.
 */
export type AuthMode = 'server' | 'mock';

/** Результат регистрации/входа: токен сессии + аккаунт. */
export interface AuthResult {
  token: string;
  account: Account;
  mode: AuthMode;
}

/** Публичная форма ключа для экрана: `sk_live_•••••`. */
export function maskApiKey(apiKey: string): string {
  if (!apiKey) return '';
  const parts = apiKey.split('_');
  if (parts.length < 3) return '•••••';
  return `${parts[0]}_${parts[1]}_•••••`;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Домен к сравнимому виду: без схемы, `www.` и пути. Пустая строка — домен
 * не задан (тогда виджет не запираем по Origin, см. lib/widget-guard.ts).
 */
export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '');
}

/** Похоже ли значение на self-serve ключ. Пилотные/демо-ключи сюда не попадают. */
export function isSelfServeKey(value: string): boolean {
  return new RegExp(`^${API_KEY_PREFIX}[a-z0-9]{${API_KEY_RANDOM_LENGTH}}$`).test(value);
}

/**
 * Новый API-ключ. `crypto.getRandomValues` есть и в браузере, и в Node 18+,
 * но в небезопасном контексте (http на локальной сети) его может не быть —
 * тогда падаем на Math.random. Ключ демонстрационный, но одинаковый формат
 * с боевым нужен, чтобы валидация в виджете и в кабинете совпадала.
 */
export function generateApiKey(): string {
  const bytes = new Uint8Array(API_KEY_RANDOM_LENGTH);
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  let random = '';
  for (let index = 0; index < bytes.length; index += 1) {
    random += KEY_ALPHABET[bytes[index] % KEY_ALPHABET.length];
  }

  return `${API_KEY_PREFIX}${random}`;
}

/**
 * Сколько диалогов израсходовано. Диалог — это сессия посетителя, поэтому
 * считаем уникальные `dialogId` в журнале, а не строки: одна беседа из десяти
 * сообщений остаётся одним диалогом и не съедает лимит в десять раз быстрее.
 */
export function countDialogs(logs: readonly ChatLogEntry[]): number {
  const seen: Record<string, true> = {};
  for (let index = 0; index < logs.length; index += 1) {
    seen[logs[index].dialogId] = true;
  }
  return Object.keys(seen).length;
}

/** Расход бесплатного лимита по журналу диалогов. */
export function usageOf(
  logs: readonly ChatLogEntry[],
  plan: AccountPlan = 'free',
  limit: number = FREE_DIALOGS,
): AccountUsage {
  const used = countDialogs(logs);
  const paid = plan !== 'free';
  const effectiveLimit = paid ? Infinity : limit;
  const exhausted = !paid && effectiveLimit > 0 && used >= effectiveLimit;

  return {
    used,
    limit,
    remaining: paid ? 0 : Math.max(effectiveLimit - used, 0),
    exhausted,
    plan,
  };
}

/** Текст для лимита: им пользуются кабинет, API и виджет. */
export function freeLimitMessage(usage: AccountUsage): string {
  if (usage.exhausted) {
    return 'Бесплатные диалоги закончились. Подключите тариф, чтобы консьерж продолжил отвечать.';
  }
  return `Осталось ${usage.remaining} из ${usage.limit} бесплатных диалогов.`;
}

/** Первый невыполненный шаг онбординга. 0 — всё пройдено. */
export function nextOnboardingStep(state: OnboardingState): 0 | 1 | 2 | 3 {
  if (!state.clinicName) return 1;
  if (!state.knowledge) return 2;
  if (!state.snippet) return 3;
  return 0;
}

export function onboardingDone(state: OnboardingState): boolean {
  return nextOnboardingStep(state) === 0;
}

/**
 * Шаги чек-листа «Начало работы» на вкладке «Обзор».
 *
 * Отдельно от `OnboardingState`: мастер настройки хранит флаги в аккаунте, а
 * чек-лист показывает прогресс по факту данных. Поэтому шаг «knowledge» здесь
 * считается по непустому тексту, а не по флагу: флаг мог остаться с прошлой
 * версии, а без текста консьерж отвечать не может.
 */
export type GettingStartedStepId = 'clinicName' | 'knowledge' | 'snippet' | 'firstDialog';

export interface GettingStartedStep {
  id: GettingStartedStepId;
  done: boolean;
}

/**
 * Прогресс чек-листа. Чистая функция — её покрывает tests/dashboard-checklist.test.mts.
 *
 * `snippet` — единственный шаг, который нельзя вывести из данных: флаг означает
 * «клиент скопировал скрипт» (его ставит и мастер настройки, и кнопка копирования
 * в обзоре). Подменять его фактом установки нельзя: `widgetEnabled` по умолчанию
 * true и означает выключатель виджета, а не вставленный на сайт скрипт.
 *
 * `firstDialog` — честный признак того, что виджет действительно работает на
 * сайте: диалог появляется только после загрузки скрипта.
 */
export function gettingStartedSteps(
  account: Pick<Account, 'clinicName' | 'knowledge' | 'onboarding'>,
  usage: Pick<AccountUsage, 'used'>,
): GettingStartedStep[] {
  return [
    { id: 'clinicName', done: account.clinicName.trim().length > 0 },
    { id: 'knowledge', done: account.knowledge.trim().length > 0 },
    { id: 'snippet', done: account.onboarding.snippet === true },
    { id: 'firstDialog', done: usage.used > 0 },
  ];
}

/** Все шаги пройдены: чек-лист можно убрать с «Обзора». */
export function gettingStartedDone(steps: readonly GettingStartedStep[]): boolean {
  return steps.every((step) => step.done);
}
