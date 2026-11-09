import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  COMMISSION_RATE,
  commissionAmount,
  generateReferralCode,
  normalizeReferralCodeOrNull,
  referralLink,
} from '@/lib/affiliate';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { serviceClient, supabaseConfigured } from '@/lib/store/supabase';
import { siteUrl } from '@/lib/site';
import { roundMoney, toPayoutUsd } from './money';
import { REFERRAL_COMMISSION_MONTHS } from './offers';
import {
  commissionMonthsForProduct,
  commissionRateForProduct,
  partnerProductOrNull,
  type PartnerProduct,
} from './products';
import type {
  AdminPartnerRow,
  AdminPartnersSnapshot,
  CommissionStatus,
  Partner,
  PartnerCommissionView,
  PartnerDashboardData,
  PartnerReferralView,
  PartnerStats,
  ReferralStatus,
} from './types';
import { PARTNER_SESSION_TTL_SECONDS } from './types';

/**
 * Серверный стор партнёрской программы: партнёры, сессии, рефералы, клики,
 * комиссии.
 *
 * Основное хранилище — Supabase (`partners`, `partner_sessions`,
 * `partner_clicks`, `referrals`, `commissions`, миграция 006_affiliate.sql).
 * Файловый fallback (`data/partners.json`) нужен по двум причинам:
 *   • локальная разработка без Supabase и интеграционная проверка без записи в
 *     боевую базу;
 *   • деплой кода раньше миграции: партнёрская программа не должна отвечать 500,
 *     пока SQL не выполнили. Наличие таблицы `partners` проверяется отдельно от
 *     `accounts` — миграция 006 может отсутствовать при рабочей 003.
 *
 * Модуль импортируется только серверными роутами: `node:crypto`, `node:fs` и
 * service_role key не должны попасть в клиентский бандл.
 */

const STORE_PATH = process.env.MONO_PARTNERS_STORE || join(process.cwd(), 'data', 'partners.json');

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface StoredPartner {
  id: string;
  name: string;
  email: string;
  /** scrypt в формате `<salt>:<hash>`. */
  passwordHash: string;
  referralCode: string;
  balance: number;
  createdAt: string;
}

interface StoredReferral {
  id: string;
  partnerId: string;
  accountId: string;
  status: ReferralStatus;
  commissionRate: number;
  /**
   * Окно комиссии подписки, месяцы; `null` — бессрочно.
   *
   * Снимок условий на момент регистрации клиента (миграция 102). У связок,
   * созданных до неё, поля нет — это исторические «пожизненные 20%».
   */
  commissionMonths?: number | null;
  createdAt: string;
}

interface StoredCommission {
  id: string;
  partnerId: string;
  referralId: string;
  /**
   * Платёж (`payments.id`), из которого выросло начисление. Ключ
   * идемпотентности: повторный вебхук не должен начислить второй раз. У строк,
   * созданных до миграции 064, поля нет.
   */
  paymentId?: string | null;
  /** Продукт программы; null — платёж без продукта (виджет-тариф, 20%). */
  product?: PartnerProduct | null;
  /** Ставка, применённая к этому платежу: 20/15/10 или политика маркетплейса. */
  rate?: number | null;
  /** Валюта начисления. Всегда USD: партнёру платят в долларах. */
  currency?: string | null;
  /** Что заплатил клиент — до перевода в валюту выплаты. */
  sourceAmount?: number | null;
  sourceCurrency?: string | null;
  /** Сумма начисления в USD. */
  amount: number;
  status: CommissionStatus;
  createdAt: string;
}

interface StoredClick {
  id: string;
  partnerId: string;
  referralCode: string;
  path: string;
  createdAt: string;
}

interface StoredSession {
  partnerId: string;
  createdAt: string;
}

interface StoreShape {
  partners: StoredPartner[];
  referrals: StoredReferral[];
  commissions: StoredCommission[];
  clicks: StoredClick[];
  sessions: Record<string, StoredSession>;
}

const EMPTY_STORE: StoreShape = { partners: [], referrals: [], commissions: [], clicks: [], sessions: {} };

/**
 * Очередь записи файлового fallback: две параллельные регистрации не должны
 * прочитать один JSON и перезаписать друг друга.
 */
let writeQueue: Promise<unknown> = Promise.resolve();

function readStore(): StoreShape {
  if (!existsSync(STORE_PATH)) return { ...EMPTY_STORE };

  try {
    const parsed = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as Partial<StoreShape>;
    return {
      partners: Array.isArray(parsed.partners) ? (parsed.partners as StoredPartner[]) : [],
      referrals: Array.isArray(parsed.referrals) ? (parsed.referrals as StoredReferral[]) : [],
      commissions: Array.isArray(parsed.commissions) ? (parsed.commissions as StoredCommission[]) : [],
      clicks: Array.isArray(parsed.clicks) ? (parsed.clicks as StoredClick[]) : [],
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
    };
  } catch (error) {
    // Битый файл не должен навсегда закрыть кабинет: начинаем с пустого стора,
    // но пишем причину в лог, иначе данные выглядят «пропавшими без следа».
    console.error(
      '[partners] store is not readable, starting empty:',
      error instanceof Error ? error.message : error,
    );
    return { ...EMPTY_STORE };
  }
}

function writeStore(store: StoreShape): void {
  mkdirSync(dirname(STORE_PATH), { recursive: true });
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
/* Ошибки, пароли, коды                                                       */
/* -------------------------------------------------------------------------- */

export class PartnerError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'PartnerError';
    this.status = status;
  }
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * scrypt с солью внутри строки: таблица partners хранит одно поле password_hash,
 * как и просили в задаче. Формат `<salt>:<hash>`, соль 16 байт hex.
 */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const separator = stored.indexOf(':');
  if (separator <= 0) return false;

  const salt = stored.slice(0, separator);
  const expected = Buffer.from(stored.slice(separator + 1), 'hex');
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function newSessionToken(): string {
  return randomBytes(32).toString('hex');
}

function publicPartner(partner: StoredPartner): Partner {
  return {
    id: partner.id,
    name: partner.name,
    email: partner.email,
    referralCode: partner.referralCode,
    balance: roundMoney(partner.balance),
    createdAt: partner.createdAt,
  };
}

/* -------------------------------------------------------------------------- */
/* Supabase                                                                   */
/* -------------------------------------------------------------------------- */

interface PartnerRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  referral_code: string;
  balance: number | string | null;
  created_at: string;
}

interface ReferralRow {
  id: string;
  partner_id: string;
  account_id: string;
  status: string;
  commission_rate: number | string;
  /** Колонка миграции 102; до неё в строке её просто нет. */
  commission_months?: number | string | null;
  created_at: string;
}

interface CommissionRow {
  id: string;
  partner_id: string;
  referral_id: string;
  /** Колонки миграции 064: до неё запросы их не выбирают (см. `commissionsHaveLedgerColumns`). */
  payment_id?: string | null;
  product?: string | null;
  rate?: number | string | null;
  currency?: string | null;
  source_amount?: number | string | null;
  source_currency?: string | null;
  amount: number | string;
  status: string;
  created_at: string;
}

interface ClickRow {
  id: string;
  partner_id: string;
  referral_code: string;
  path: string;
  created_at: string;
}

/**
 * Готова ли схема партнёрки в Supabase. Проверяем именно `partners`, а не
 * общий `isSupabaseReady()`: миграция 006 может быть не выполнена при рабочей
 * 003, и тогда приложение должно уйти в файловый fallback, а не в 500.
 */
let affiliateSchemaReady: boolean | null = null;
let affiliateProbeAt = 0;
const AFFILIATE_RETRY_AFTER_MS = 30_000;

async function getSupabase(): Promise<boolean> {
  if (!supabaseConfigured()) return false;
  if (affiliateSchemaReady === true) return true;
  if (affiliateSchemaReady === false && Date.now() - affiliateProbeAt < AFFILIATE_RETRY_AFTER_MS) {
    return false;
  }

  const client = serviceClient();
  if (!client) return false;

  const { error } = await client.from('partners').select('id').limit(1);
  affiliateSchemaReady = !error;

  if (error) {
    affiliateProbeAt = Date.now();
    console.warn(
      '[partners] Supabase schema is not ready, using file fallback:',
      error.message,
      '— выполните supabase/migrations/006_affiliate.sql',
    );
  }

  return affiliateSchemaReady;
}

/** Сброс кэша проверки схемы — для тестов и скриптов миграции. */
export function resetAffiliateSupabaseCache(): void {
  affiliateSchemaReady = null;
  affiliateProbeAt = 0;
}

function supabaseClientOrThrow() {
  const client = serviceClient();
  if (!client) throw new PartnerError('Supabase не настроен', 503);
  return client;
}

function partnerFromRow(row: PartnerRow): StoredPartner {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    referralCode: row.referral_code,
    balance: Number(row.balance ?? 0),
    createdAt: row.created_at,
  };
}

function referralFromRow(row: ReferralRow): StoredReferral {
  return {
    id: row.id,
    partnerId: row.partner_id,
    accountId: row.account_id,
    status: row.status === 'pending' ? 'pending' : 'active',
    commissionRate: Number(row.commission_rate ?? COMMISSION_RATE),
    commissionMonths:
      row.commission_months === null || row.commission_months === undefined
        ? null
        : Number(row.commission_months),
    createdAt: row.created_at,
  };
}

function commissionFromRow(row: CommissionRow): StoredCommission {
  return {
    id: row.id,
    partnerId: row.partner_id,
    referralId: row.referral_id,
    paymentId: row.payment_id ?? null,
    product: partnerProductOrNull(row.product),
    rate: row.rate === null || row.rate === undefined ? null : Number(row.rate),
    currency: row.currency ?? 'USD',
    sourceAmount:
      row.source_amount === null || row.source_amount === undefined
        ? null
        : Number(row.source_amount),
    sourceCurrency: row.source_currency ?? null,
    amount: Number(row.amount ?? 0),
    status: row.status === 'paid' ? 'paid' : 'unpaid',
    createdAt: row.created_at,
  };
}

async function supabasePartnerBy(
  column: 'id' | 'email' | 'referral_code',
  value: string,
): Promise<StoredPartner | null> {
  const { data, error } = await supabaseClientOrThrow()
    .from('partners')
    .select('*')
    .eq(column, value)
    .maybeSingle();

  if (error) throw new PartnerError('Не удалось прочитать партнёра из Supabase', 500);
  return data ? partnerFromRow(data as PartnerRow) : null;
}

async function insertSupabasePartnerSession(partnerId: string): Promise<string> {
  const token = newSessionToken();
  const { error } = await supabaseClientOrThrow()
    .from('partner_sessions')
    .insert({ token, partner_id: partnerId, created_at: new Date().toISOString() });

  if (error) throw new PartnerError('Не удалось создать сессию партнёра', 500);
  return token;
}

async function insertSupabasePartner(partner: StoredPartner): Promise<void> {
  const { error } = await supabaseClientOrThrow().from('partners').insert({
    id: partner.id,
    name: partner.name,
    email: partner.email,
    password_hash: partner.passwordHash,
    referral_code: partner.referralCode,
    balance: partner.balance,
    created_at: partner.createdAt,
  });

  if (error) {
    // Один код на всю базу: уникальность referral_code защищает от того, чтобы
    // два партнёра получали клиентов друг друга.
    if (error.code === '23505' && /referral_code/i.test(error.message)) {
      throw new PartnerError('Не удалось подобрать свободный код — попробуйте ещё раз', 409);
    }
    if (error.code === '23505') {
      throw new PartnerError('Партнёр с таким email уже есть — войдите', 409);
    }
    throw new PartnerError('Не удалось создать партнёра', 500);
  }
}

async function supabaseReferralsOf(partnerId: string): Promise<StoredReferral[]> {
  const { data, error } = await supabaseClientOrThrow()
    .from('referrals')
    .select('*')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false });

  if (error) throw new PartnerError('Не удалось прочитать привлечённых клиентов', 500);
  return ((data || []) as ReferralRow[]).map(referralFromRow);
}

async function supabaseCommissionsOf(partnerId: string): Promise<StoredCommission[]> {
  const { data, error } = await supabaseClientOrThrow()
    .from('commissions')
    .select('*')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) throw new PartnerError('Не удалось прочитать начисления', 500);
  return ((data || []) as CommissionRow[]).map(commissionFromRow);
}

async function supabaseClickCount(partnerId: string): Promise<number> {
  const { count, error } = await supabaseClientOrThrow()
    .from('partner_clicks')
    .select('id', { count: 'exact', head: true })
    .eq('partner_id', partnerId);

  // Клики — метрика «приятно иметь»: сбой счётчика не должен ломать кабинет.
  if (error) {
    console.warn('[partners] click count failed:', error.message);
    return 0;
  }
  return count ?? 0;
}

/**
 * Применена ли миграция 064 — есть ли в `commissions` колонки продукта, ставки,
 * валюты и `payment_id`.
 *
 * Деплой кода раньше SQL не должен останавливать начисления: без этих колонок
 * вставка падает, а деньги партнёру уже обещаны. Поэтому колонки проверяются
 * один раз (как готовность схемы партнёрки), и при их отсутствии начисление
 * пишется прежним набором полей — 20% без привязки к платежу.
 */
let commissionColumnsReady: boolean | null = null;
let commissionProbeAt = 0;
const COMMISSION_PROBE_RETRY_MS = 30_000;

async function commissionsHaveLedgerColumns(): Promise<boolean> {
  if (commissionColumnsReady === true) return true;
  if (
    commissionColumnsReady === false &&
    Date.now() - commissionProbeAt < COMMISSION_PROBE_RETRY_MS
  ) {
    return false;
  }

  const { error } = await supabaseClientOrThrow()
    .from('commissions')
    .select('id, payment_id, product, rate, currency, source_amount, source_currency')
    .limit(1);

  commissionColumnsReady = !error;

  if (error) {
    commissionProbeAt = Date.now();
    console.warn(
      '[partners] commissions ledger columns are missing, using legacy insert:',
      error.message,
      '— выполните supabase/migrations/064_partner_commission_products.sql',
    );
  }

  return commissionColumnsReady;
}

/** Сброс кэша проверки колонок — для тестов и скриптов миграции. */
export function resetCommissionColumnsCache(): void {
  commissionColumnsReady = null;
  commissionProbeAt = 0;
}

/** Начисление по платежу. null — платёж не начислялся. */
async function supabaseCommissionByPaymentId(paymentId: string): Promise<StoredCommission | null> {
  const { data, error } = await supabaseClientOrThrow()
    .from('commissions')
    .select('*')
    .eq('payment_id', paymentId)
    .maybeSingle();

  // Проверка идемпотентности не должна превращать повтор вебхука в 500.
  if (error) {
    console.warn('[partners] commission lookup by payment failed:', error.message);
    return null;
  }
  return data ? commissionFromRow(data as CommissionRow) : null;
}

/** Ошибки PostgREST/PostgreSQL «такой колонки нет» — признак неприменённой 064. */
function isMissingColumnError(error: { code?: string; message?: string }): boolean {
  if (error.code === '42703' || error.code === 'PGRST204') return true;
  return /column .* does not exist/i.test(error.message ?? '');
}

/**
 * Сколько комиссий уже начислено по связке и продукту.
 *
 * Окно подписки считаем в платежах, а не в календарных месяцах: клиент платит
 * раз в 30 дней, и «третий платёж» — это и есть третий месяц окна. Такой счёт
 * детерминирован и не зависит от часового пояса.
 *
 * Ошибка чтения не должна отнимать у партнёра деньги: возвращаем `null`, и
 * вызывающий начисляет комиссию (fail-open), а не молча обнуляет выплату.
 */
async function supabaseCommissionCount(
  referralId: string,
  product: string,
): Promise<number | null> {
  const { count, error } = await supabaseClientOrThrow()
    .from('commissions')
    .select('id', { count: 'exact', head: true })
    .eq('referral_id', referralId)
    .eq('product', product);

  if (error) {
    console.warn('[partners] commission window count failed:', error.message);
    return null;
  }
  return count ?? 0;
}

/* -------------------------------------------------------------------------- */
/* Сборка среза                                                               */
/* -------------------------------------------------------------------------- */

function statsOf(
  referrals: StoredReferral[],
  commissions: StoredCommission[],
  clicks: number,
): PartnerStats {
  let earned = 0;
  let unpaid = 0;
  let paid = 0;

  for (let index = 0; index < commissions.length; index += 1) {
    const commission = commissions[index];
    earned += commission.amount;
    if (commission.status === 'paid') paid += commission.amount;
    else unpaid += commission.amount;
  }

  return {
    clicks,
    referrals: referrals.length,
    activeReferrals: referrals.filter((referral) => referral.status === 'active').length,
    earned: roundMoney(earned),
    unpaid: roundMoney(unpaid),
    paid: roundMoney(paid),
  };
}

function clinicNamesFor(
  referrals: StoredReferral[],
  accounts: { id: string; clinicName: string }[],
): Record<string, string> {
  const byId: Record<string, string> = {};
  for (let index = 0; index < accounts.length; index += 1) {
    const account = accounts[index];
    byId[account.id] = account.clinicName.trim();
  }

  const names: Record<string, string> = {};
  for (let index = 0; index < referrals.length; index += 1) {
    const referral = referrals[index];
    names[referral.accountId] = byId[referral.accountId] || 'Компания без названия';
  }
  return names;
}

function referralViews(
  referrals: StoredReferral[],
  clinicNames: Record<string, string>,
): PartnerReferralView[] {
  return referrals.map((referral) => ({
    id: referral.id,
    clinicName: clinicNames[referral.accountId] || 'Компания без названия',
    status: referral.status,
    commissionRate: referral.commissionRate,
    createdAt: referral.createdAt,
  }));
}

function commissionViews(
  commissions: StoredCommission[],
  referrals: StoredReferral[],
  clinicNames: Record<string, string>,
): PartnerCommissionView[] {
  const referralById: Record<string, StoredReferral> = {};
  for (let index = 0; index < referrals.length; index += 1) {
    referralById[referrals[index].id] = referrals[index];
  }

  return commissions.map((commission) => {
    const referral = referralById[commission.referralId];
    return {
      id: commission.id,
      amount: roundMoney(commission.amount),
      status: commission.status,
      clinicName: referral ? clinicNames[referral.accountId] || 'Компания без названия' : '—',
      product: commission.product ?? null,
      rate: commission.rate ?? null,
      currency: 'USD',
      createdAt: commission.createdAt,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Регистрация и вход партнёра                                                */
/* -------------------------------------------------------------------------- */

export interface PartnerRegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface PartnerAuthResult {
  partner: Partner;
  token: string;
}

/** Регистрация: создаёт партнёра, уникальный код и сессию кабинета. */
export async function registerPartner(input: PartnerRegisterInput): Promise<PartnerAuthResult> {
  const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 120);
  const email = normalizeEmail(input.email);
  const password = input.password;

  if (name.length < 2) throw new PartnerError('Укажите имя — как к вам обращаться');
  if (!EMAIL_PATTERN.test(email)) throw new PartnerError('Укажите корректный email');
  if (password.length < 8) throw new PartnerError('Пароль должен быть не короче 8 символов');

  const createdAt = new Date().toISOString();

  if (await getSupabase()) {
    const existing = await supabasePartnerBy('email', email);
    if (existing) throw new PartnerError('Партнёр с таким email уже есть — войдите', 409);

    const passwordHash = hashPassword(password);

    // Код генерируется случайно; коллизию ловим по unique(referral_code) и
    // повторяем. Практически недостижимо, но цикл дешевле, чем «попробуйте
    // позже» у пользователя.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const partner: StoredPartner = {
        id: randomUUID(),
        name,
        email,
        passwordHash,
        referralCode: generateReferralCode(),
        balance: 0,
        createdAt,
      };

      try {
        await insertSupabasePartner(partner);
      } catch (error) {
        if (error instanceof PartnerError && /свободный код/.test(error.message)) continue;
        throw error;
      }

      const token = await insertSupabasePartnerSession(partner.id);
      return { partner: publicPartner(partner), token };
    }

    throw new PartnerError('Не удалось подобрать свободный код — попробуйте ещё раз', 500);
  }

  const passwordHash = hashPassword(password);

  return mutate((store) => {
    if (store.partners.some((partner) => partner.email === email)) {
      throw new PartnerError('Партнёр с таким email уже есть — войдите', 409);
    }

    let referralCode = generateReferralCode();
    for (let attempt = 0; attempt < 5 && store.partners.some((p) => p.referralCode === referralCode); attempt += 1) {
      referralCode = generateReferralCode();
    }

    const partner: StoredPartner = {
      id: randomUUID(),
      name,
      email,
      passwordHash,
      referralCode,
      balance: 0,
      createdAt,
    };

    store.partners.push(partner);

    const token = newSessionToken();
    store.sessions[token] = { partnerId: partner.id, createdAt: new Date().toISOString() };

    return { partner: publicPartner(partner), token };
  });
}

/** Вход по email и паролю. */
export async function loginPartner(email: string, password: string): Promise<PartnerAuthResult> {
  const normalized = normalizeEmail(email);

  if (await getSupabase()) {
    const partner = await supabasePartnerBy('email', normalized);
    if (!partner || !verifyPassword(password, partner.passwordHash)) {
      throw new PartnerError('Неверный email или пароль', 401);
    }

    const token = await insertSupabasePartnerSession(partner.id);
    return { partner: publicPartner(partner), token };
  }

  return mutate((store) => {
    const partner = store.partners.find((item) => item.email === normalized);
    if (!partner || !verifyPassword(password, partner.passwordHash)) {
      throw new PartnerError('Неверный email или пароль', 401);
    }

    const token = newSessionToken();
    store.sessions[token] = { partnerId: partner.id, createdAt: new Date().toISOString() };
    return { partner: publicPartner(partner), token };
  });
}

/** Партнёр по токену сессии. null — токен неизвестен/просрочен. */
export async function partnerBySession(token: string | null): Promise<Partner | null> {
  if (!token) return null;

  const ttlMs = PARTNER_SESSION_TTL_SECONDS * 1000;

  if (await getSupabase()) {
    const { data, error } = await supabaseClientOrThrow()
      .from('partner_sessions')
      .select('partner_id, created_at')
      .eq('token', token)
      .maybeSingle();

    if (error) throw new PartnerError('Не удалось проверить сессию', 500);
    if (!data) return null;

    const session = data as { partner_id: string; created_at: string };
    const created = Date.parse(session.created_at);

    // Cookie живёт 30 дней, и серверная сессия должна истекать так же: иначе
    // украденный токен работал бы бессрочно, даже после истечения cookie.
    if (!Number.isFinite(created) || Date.now() - created > ttlMs) {
      await supabaseClientOrThrow()
        .from('partner_sessions')
        .delete()
        .eq('token', token)
        .then(() => undefined, () => undefined);
      return null;
    }

    const partner = await supabasePartnerBy('id', session.partner_id);
    return partner ? publicPartner(partner) : null;
  }

  const store = readStore();
  const session = store.sessions[token];
  if (!session) return null;

  const created = Date.parse(session.createdAt);
  if (!Number.isFinite(created) || Date.now() - created > ttlMs) return null;

  const partner = store.partners.find((item) => item.id === session.partnerId);
  return partner ? publicPartner(partner) : null;
}

export async function logoutPartner(token: string | null): Promise<void> {
  if (!token) return;

  if (await getSupabase()) {
    const { error } = await supabaseClientOrThrow()
      .from('partner_sessions')
      .delete()
      .eq('token', token);
    if (error) throw new PartnerError('Не удалось завершить сессию', 500);
    return;
  }

  await mutate((store) => {
    delete store.sessions[token];
  });
}

/** Партнёр по публичному коду из ссылки. null — код неизвестен. */
export async function partnerByReferralCode(rawCode: string): Promise<Partner | null> {
  const code = normalizeReferralCodeOrNull(rawCode);
  if (!code) return null;

  if (await getSupabase()) {
    const partner = await supabasePartnerBy('referral_code', code);
    return partner ? publicPartner(partner) : null;
  }

  const partner = readStore().partners.find((item) => item.referralCode === code);
  return partner ? publicPartner(partner) : null;
}

/* -------------------------------------------------------------------------- */
/* Трекинг                                                                    */
/* -------------------------------------------------------------------------- */

/** Ссылка для кабинета: собирается из siteUrl, а не из заголовков запроса. */
export function partnerReferralLink(code: string): string {
  return referralLink(code, siteUrl);
}

/**
 * Клик по реферальной ссылке. Не бросает: аналитика не важнее загрузки
 * страницы, поэтому любые сбои только логируются.
 */
export async function recordReferralClick(rawCode: string, rawPath: string): Promise<boolean> {
  const code = normalizeReferralCodeOrNull(rawCode);
  if (!code) return false;

  const path = rawPath.replace(/[\u0000-\u001f]/g, '').slice(0, 200);

  try {
    const partner = await partnerByReferralCode(code);
    if (!partner) return false;

    if (await getSupabase()) {
      const { error } = await supabaseClientOrThrow().from('partner_clicks').insert({
        id: randomUUID(),
        partner_id: partner.id,
        referral_code: code,
        path,
        created_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return true;
    }

    await mutate((store) => {
      store.clicks.push({
        id: randomUUID(),
        partnerId: partner.id,
        referralCode: code,
        path,
        createdAt: new Date().toISOString(),
      });
      // Счётчик кликов — не отчётность: храним последние 20 000, чтобы файл не
      // рос бесконечно на долгоживущем инстансе.
      if (store.clicks.length > 20_000) store.clicks = store.clicks.slice(-20_000);
    });
    return true;
  } catch (error) {
    console.error(
      '[partners] click tracking failed:',
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/**
 * Связка «клиент → партнёр» при регистрации.
 *
 * Один аккаунт привязывается один раз (`unique(account_id)`): если клиент
 * зарегистрировался раньше по другой ссылке, второй код не переписывает
 * источник. Возвращает созданный реферал или null.
 */
export async function createReferralForAccount(
  accountId: string,
  rawCode: string | null,
): Promise<{
  id: string;
  partnerId: string;
  commissionRate: number;
  commissionMonths: number | null;
} | null> {
  const code = normalizeReferralCodeOrNull(rawCode);
  if (!code) return null;

  const partner = await partnerByReferralCode(code);
  if (!partner) return null;

  const createdAt = new Date().toISOString();

  if (await getSupabase()) {
    const base = {
      id: randomUUID(),
      partner_id: partner.id,
      account_id: accountId,
      status: 'active',
      commission_rate: COMMISSION_RATE,
      created_at: createdAt,
    };

    /*
     * Снимок окна подписки пишется в момент связки: смена политики не должна
     * менять условия уже приведённого клиента. `REFERRAL_COMMISSION_MONTHS` —
     * текущая политика, а не константа «3» внутри SQL.
     *
     * Деплой раньше миграции 102 не должен ломать регистрацию: если колонки ещё
     * нет, связку создаём без неё. Тогда `commission_months` останется NULL, и
     * начисление возьмёт окно из `PARTNER_POLICY` — для новых продуктов это те
     * же 3 месяца.
     */
    const insertReferral = (payload: Record<string, unknown>) =>
      supabaseClientOrThrow().from('referrals').insert(payload).select('id').maybeSingle();

    let windowApplied = true;
    let inserted = await insertReferral({
      ...base,
      commission_months: REFERRAL_COMMISSION_MONTHS,
    });

    if (inserted.error && isMissingColumnError(inserted.error)) {
      windowApplied = false;
      console.warn(
        '[partners] referrals.commission_months is missing, inserting without the window',
        '— выполните supabase/migrations/102_partner_marketplace_commissions.sql',
      );
      inserted = await insertReferral(base);
    }

    const { data, error } = inserted;

    if (error) {
      // 23505 = аккаунт уже привязан. Это нормальная ситуация, не ошибка.
      if (error.code === '23505') return null;
      throw new PartnerError('Не удалось создать связку с партнёром', 500);
    }

    return data
      ? {
          id: (data as { id: string }).id,
          partnerId: partner.id,
          commissionRate: COMMISSION_RATE,
          commissionMonths: windowApplied ? REFERRAL_COMMISSION_MONTHS : null,
        }
      : null;
  }

  return mutate((store) => {
    if (store.referrals.some((referral) => referral.accountId === accountId)) return null;

    const referral: StoredReferral = {
      id: randomUUID(),
      partnerId: partner.id,
      accountId,
      status: 'active',
      commissionRate: COMMISSION_RATE,
      commissionMonths: REFERRAL_COMMISSION_MONTHS,
      createdAt,
    };
    store.referrals.push(referral);

    return {
      id: referral.id,
      partnerId: partner.id,
      commissionRate: referral.commissionRate,
      commissionMonths: referral.commissionMonths ?? null,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Комиссии                                                                   */
/* -------------------------------------------------------------------------- */

/** Что нужно знать о платеже, чтобы начислить партнёру комиссию. */
export interface CommissionInput {
  /** Аккаунт клиента, чей платёж комиссионируется. */
  accountId: string;
  /** Сумма платежа в его собственной валюте (USD или GEL). */
  amount: number;
  /** Валюта платежа. По умолчанию USD. */
  currency?: string;
  /**
   * Что продал партнёр. null/undefined — платёж без продукта: виджет-тариф или
   * крипто-оплата. Тогда работает прежняя ставка из `referrals.commission_rate`.
   */
  product?: PartnerProduct | null;
  /** `payments.id`: ключ идемпотентности. Без него защита от двойного начисления — нет. */
  paymentId?: string | null;
}

export interface CommissionResult {
  partnerId: string;
  commissionId: string;
  /** Сумма начисления в валюте выплаты (USD). */
  amount: number;
  /** Ставка, применённая к этому платежу: политика программы или историческая 20/15/10. */
  rate: number;
  currency: 'USD';
  product: PartnerProduct | null;
  /** true — платёж уже начислялся; повторно деньги не считались и баланс не менялся. */
  duplicate: boolean;
}

function commissionResultOf(commission: StoredCommission): CommissionResult {
  const product = commission.product ?? null;
  return {
    partnerId: commission.partnerId,
    commissionId: commission.id,
    amount: roundMoney(commission.amount),
    rate: commission.rate ?? commissionRateForProduct(product),
    currency: 'USD',
    product,
    duplicate: true,
  };
}

/**
 * Начисление партнёру с платежа клиента.
 *
 * Вызывается после успешной записи платежа — и из админской активации тарифа, и
 * из крипто-вебхука (`lib/payments/activate.ts`). Раньше второй путь комиссию не
 * создавал вовсе: клиент, оплативший криптой, приносил партнёру ноль, и это было
 * не видно ни в одном отчёте.
 *
 * Ставка выбирается по продукту: для исторических продуктов — замороженные
 * 20/15/10 (`PARTNER_PRODUCT_RATE`), для агентов маркетплейса — `PARTNER_POLICY`
 * (20% с разовых услуг и внедрений, 25% с подписок). Для платежей без продукта
 * работает `referrals.commission_rate` (исторические 20%).
 *
 * Окно подписки также живёт в деньгах: комиссия создаётся только за первые
 * `referrals.commission_months` платежей по подписке (миграция 102). Иначе
 * лендинг обещал бы 3 месяца, а биллинг платил пожизненно.
 * Сумма всегда переводится в валюту выплаты: партнёру платят в долларах, поэтому
 * платёж в лари сначала делится на курс, а не выдаётся за доллар.
 *
 * Не бросает исключение наружу: платёж уже принят, и ошибка начисления не должна
 * откатывать тариф или ломать вебхук провайдера. Ошибку логируем, возвращаем null.
 */
export async function createCommissionForPayment(
  input: CommissionInput,
): Promise<CommissionResult | null> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return null;

  // Клиент заплатил 99 ₾ — это 99/курс долларов, а не $99.
  const payout = toPayoutUsd(input.amount, input.currency ?? 'USD');
  if (payout.amount <= 0) return null;

  const product = partnerProductOrNull(input.product);
  const paymentId = input.paymentId?.trim() || null;

  if (await getSupabase()) {
    const ledger = await commissionsHaveLedgerColumns();

    // Быстрая проверка до вставки: повтор вебхука должен вернуть уже созданное
    // начисление, а не второе. Гонку двух одновременных запросов закрывает
    // unique-индекс `commissions_payment_id_key` (миграция 064).
    if (ledger && paymentId) {
      const existing = await supabaseCommissionByPaymentId(paymentId);
      if (existing) return commissionResultOf(existing);
    }

    const { data, error } = await supabaseClientOrThrow()
      .from('referrals')
      .select('*')
      .eq('account_id', input.accountId)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      console.error('[partners] referral lookup failed:', error.message);
      return null;
    }
    if (!data) return null;

    const referral = data as ReferralRow;
    // Продукт важнее ставки связки: условия программы, а не договор конкретного
    // партнёра. Исторические продукты дают 20/15/10, агенты маркетплейса — 20%
    // с разовых услуг и 25% с подписок. Без продукта — прежнее поведение.
    const rate = product
      ? commissionRateForProduct(product)
      : Number(referral.commission_rate);

    /*
     * Окно подписки. Снимок условий лежит в `referrals.commission_months`
     * (миграция 102); у связок до неё его нет — тогда работает текущая политика.
     * Начисление сверх окна не создаётся вовсе: в кабинете не должно появляться
     * комиссий с нулём, они ломают доверие к сумме.
     *
     * Проверяем только при живом ledger: без колонки `product` (миграция 064)
     * считать нечего, а легаси-вставка и так пишет 20% без продукта.
     */
    if (ledger && product) {
      const windowMonths = commissionMonthsForProduct(product);
      if (windowMonths !== null) {
        const snapshot = referral.commission_months;
        const limit = snapshot === null || snapshot === undefined ? windowMonths : Number(snapshot);
        const used = await supabaseCommissionCount(referral.id, product);
        if (used !== null && used >= limit) {
          console.info(
            '[partners] subscription commission window is closed:',
            JSON.stringify({ referralId: referral.id, product, used, limit }),
          );
          return null;
        }
      }
    }

    const commission = commissionAmount(payout.amount, rate);
    if (commission <= 0) return null;

    const commissionId = randomUUID();
    const signature = {
      id: commissionId,
      partner_id: referral.partner_id,
      referral_id: referral.id,
      amount: commission,
      status: 'unpaid',
      created_at: new Date().toISOString(),
    };
    const withLedger = {
      ...signature,
      payment_id: paymentId,
      product,
      rate,
      currency: payout.currency,
      source_amount: payout.sourceAmount,
      source_currency: payout.sourceCurrency,
    };

    const { error: insertError } = await supabaseClientOrThrow()
      .from('commissions')
      .insert(ledger ? withLedger : signature);

    if (insertError) {
      // 23505 — гонка вебхуков: строку успел вставить соседний запрос.
      if (insertError.code === '23505' && ledger && paymentId) {
        const existing = await supabaseCommissionByPaymentId(paymentId);
        if (existing) return commissionResultOf(existing);
      }

      // Миграция 064 не применена: пишем в прежнем виде, чтобы начисление не
      // потерялось, и запоминаем, что колонок нет, до следующей проверки.
      if (ledger && isMissingColumnError(insertError)) {
        commissionColumnsReady = false;
        commissionProbeAt = Date.now();
        console.warn(
          '[partners] commissions ledger columns are missing, falling back to legacy insert',
        );

        const { error: legacyError } = await supabaseClientOrThrow()
          .from('commissions')
          .insert(signature);

        if (legacyError) {
          console.error('[partners] commission insert failed:', legacyError.message);
          return null;
        }
      } else {
        console.error('[partners] commission insert failed:', insertError.message);
        return null;
      }
    }

    await incrementSupabaseBalance(referral.partner_id, commission);
    return {
      partnerId: referral.partner_id,
      commissionId,
      amount: commission,
      rate,
      currency: payout.currency,
      product,
      duplicate: false,
    };
  }

  return mutate((store) => {
    if (paymentId) {
      const existing = store.commissions.find((item) => item.paymentId === paymentId);
      if (existing) return commissionResultOf(existing);
    }

    const referral = store.referrals.find(
      (item) => item.accountId === input.accountId && item.status === 'active',
    );
    if (!referral) return null;

    const rate = product
      ? commissionRateForProduct(product)
      : referral.commissionRate;

    // То же окно подписки, что и в Supabase-ветке: считаем платежи по связке и
    // продукту. В файловом сторе ledger всегда «полный», поэтому проверка
    // безусловна.
    if (product) {
      const windowMonths = commissionMonthsForProduct(product);
      if (windowMonths !== null) {
        const limit = referral.commissionMonths ?? windowMonths;
        const used = store.commissions.filter(
          (item) => item.referralId === referral.id && item.product === product,
        ).length;
        if (used >= limit) return null;
      }
    }

    const commission = commissionAmount(payout.amount, rate);
    if (commission <= 0) return null;

    const record: StoredCommission = {
      id: randomUUID(),
      partnerId: referral.partnerId,
      referralId: referral.id,
      paymentId,
      product,
      rate,
      currency: payout.currency,
      sourceAmount: payout.sourceAmount,
      sourceCurrency: payout.sourceCurrency,
      amount: commission,
      status: 'unpaid',
      createdAt: new Date().toISOString(),
    };
    store.commissions.push(record);

    const partner = store.partners.find((item) => item.id === referral.partnerId);
    if (partner) partner.balance = roundMoney(partner.balance + commission);

    return {
      partnerId: referral.partnerId,
      commissionId: record.id,
      amount: commission,
      rate,
      currency: payout.currency,
      product,
      duplicate: false,
    };
  });
}

/**
 * Кэш баланса партнёра. Источник правды — неоплаченные комиссии: если апдейт
 * баланса не прошёл, админка всё равно покажет правильную задолженность.
 */
async function incrementSupabaseBalance(partnerId: string, amount: number): Promise<void> {
  try {
    const { data, error } = await supabaseClientOrThrow()
      .from('partners')
      .select('balance')
      .eq('id', partnerId)
      .maybeSingle();

    if (error || !data) return;

    const current = Number((data as { balance: number | string | null }).balance ?? 0);
    const { error: updateError } = await supabaseClientOrThrow()
      .from('partners')
      .update({ balance: roundMoney(current + amount) })
      .eq('id', partnerId);

    if (updateError) console.error('[partners] balance update failed:', updateError.message);
  } catch (error) {
    console.error(
      '[partners] balance update failed:',
      error instanceof Error ? error.message : error,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Кабинет партнёра                                                           */
/* -------------------------------------------------------------------------- */

/** Всё для /partners/dashboard одним запросом: партнёр, статистика, списки. */
export async function partnerDashboard(partnerId: string): Promise<PartnerDashboardData | null> {
  if (await getSupabase()) {
    const partner = await supabasePartnerBy('id', partnerId);
    if (!partner) return null;

    const [referrals, commissions, clicks, accounts] = await Promise.all([
      supabaseReferralsOf(partnerId),
      supabaseCommissionsOf(partnerId),
      supabaseClickCount(partnerId),
      listAccountsForAdmin(),
    ]);

    const clinicNames = clinicNamesFor(referrals, accounts);

    return {
      partner: publicPartner(partner),
      stats: statsOf(referrals, commissions, clicks),
      referralLink: partnerReferralLink(partner.referralCode),
      referrals: referralViews(referrals, clinicNames),
      commissions: commissionViews(commissions, referrals, clinicNames),
      storageMode: 'supabase',
    };
  }

  const store = readStore();
  const partner = store.partners.find((item) => item.id === partnerId);
  if (!partner) return null;

  const referrals = store.referrals
    .filter((referral) => referral.partnerId === partnerId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const commissions = store.commissions
    .filter((commission) => commission.partnerId === partnerId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 500);
  const clicks = store.clicks.filter((click) => click.partnerId === partnerId).length;

  const accounts = await listAccountsForAdmin();
  const clinicNames = clinicNamesFor(referrals, accounts);

  return {
    partner: publicPartner(partner),
    stats: statsOf(referrals, commissions, clicks),
    referralLink: partnerReferralLink(partner.referralCode),
    referrals: referralViews(referrals, clinicNames),
    commissions: commissionViews(commissions, referrals, clinicNames),
    storageMode: 'file',
  };
}

/* -------------------------------------------------------------------------- */
/* Админка                                                                    */
/* -------------------------------------------------------------------------- */

function adminRows(
  partners: StoredPartner[],
  referrals: StoredReferral[],
  commissions: StoredCommission[],
  clicks: StoredClick[],
): AdminPartnerRow[] {
  return partners
    .map((partner) => {
      const ownReferrals = referrals.filter((referral) => referral.partnerId === partner.id);
      const ownCommissions = commissions.filter((commission) => commission.partnerId === partner.id);

      let earned = 0;
      let owed = 0;
      let paid = 0;
      for (let index = 0; index < ownCommissions.length; index += 1) {
        const commission = ownCommissions[index];
        earned += commission.amount;
        if (commission.status === 'paid') paid += commission.amount;
        else owed += commission.amount;
      }

      return {
        id: partner.id,
        name: partner.name,
        email: partner.email,
        referralCode: partner.referralCode,
        referrals: ownReferrals.length,
        activeReferrals: ownReferrals.filter((referral) => referral.status === 'active').length,
        owed: roundMoney(owed),
        earned: roundMoney(earned),
        paid: roundMoney(paid),
        clicks: clicks.filter((click) => click.partnerId === partner.id).length,
        createdAt: partner.createdAt,
      };
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/** Таблица «Партнёры» для админки. */
export async function listPartnersForAdmin(): Promise<AdminPartnersSnapshot> {
  if (await getSupabase()) {
    const client = supabaseClientOrThrow();
    const [partnersResult, referralsResult, commissionsResult, clicksResult] = await Promise.all([
      client.from('partners').select('*').order('created_at', { ascending: false }),
      client.from('referrals').select('*'),
      client.from('commissions').select('*'),
      client.from('partner_clicks').select('id, partner_id, referral_code, path, created_at'),
    ]);

    if (partnersResult.error) throw new PartnerError('Не удалось прочитать партнёров', 500);
    if (referralsResult.error) throw new PartnerError('Не удалось прочитать связки партнёров', 500);
    if (commissionsResult.error) throw new PartnerError('Не удалось прочитать начисления', 500);
    if (clicksResult.error) {
      // Клики — необязательная метрика: без них таблица остаётся полезной.
      console.warn('[partners] clicks read failed:', clicksResult.error.message);
    }

    const partners = ((partnersResult.data || []) as PartnerRow[]).map(partnerFromRow);
    const referrals = ((referralsResult.data || []) as ReferralRow[]).map(referralFromRow);
    const commissions = ((commissionsResult.data || []) as CommissionRow[]).map(commissionFromRow);
    const clicks = (clicksResult.data || []) as ClickRow[];

    const rows = adminRows(
      partners,
      referrals,
      commissions,
      clicks.map((click) => ({
        id: click.id,
        partnerId: click.partner_id,
        referralCode: click.referral_code,
        path: click.path,
        createdAt: click.created_at,
      })),
    );

    return {
      partners: rows,
      totalOwed: roundMoney(rows.reduce((sum, row) => sum + row.owed, 0)),
      generatedAt: new Date().toISOString(),
      storageMode: 'supabase',
    };
  }

  const store = readStore();
  const rows = adminRows(store.partners, store.referrals, store.commissions, store.clicks);

  return {
    partners: rows,
    totalOwed: roundMoney(rows.reduce((sum, row) => sum + row.owed, 0)),
    generatedAt: new Date().toISOString(),
    storageMode: 'file',
  };
}

/**
 * «Отметить как выплачено»: все неоплаченные комиссии партнёра становятся paid,
 * баланс обнуляется. Сумма возвращается для audit log и сообщения в админке.
 */
export async function markPartnerPaid(partnerId: string): Promise<{ paid: number }> {
  if (await getSupabase()) {
    const { data: partnerRow, error: partnerError } = await supabaseClientOrThrow()
      .from('partners')
      .select('id')
      .eq('id', partnerId)
      .maybeSingle();

    if (partnerError) throw new PartnerError('Не удалось прочитать партнёра', 500);
    if (!partnerRow) throw new PartnerError('Партнёр не найден', 404);

    const { data, error } = await supabaseClientOrThrow()
      .from('commissions')
      .select('id, amount')
      .eq('partner_id', partnerId)
      .eq('status', 'unpaid');

    if (error) throw new PartnerError('Не удалось прочитать задолженность', 500);

    const unpaid = (data || []) as { id: string; amount: number | string }[];
    const amount = roundMoney(unpaid.reduce((sum, row) => sum + Number(row.amount ?? 0), 0));

    if (unpaid.length > 0) {
      const { error: markError } = await supabaseClientOrThrow()
        .from('commissions')
        .update({ status: 'paid' })
        .eq('partner_id', partnerId)
        .eq('status', 'unpaid');

      if (markError) throw new PartnerError('Не удалось отметить выплату', 500);
    }

    const { error: balanceError } = await supabaseClientOrThrow()
      .from('partners')
      .update({ balance: 0 })
      .eq('id', partnerId);

    if (balanceError) throw new PartnerError('Не удалось обнулить баланс партнёра', 500);
    return { paid: amount };
  }

  return mutate((store) => {
    const partner = store.partners.find((item) => item.id === partnerId);
    if (!partner) throw new PartnerError('Партнёр не найден', 404);

    let amount = 0;
    for (let index = 0; index < store.commissions.length; index += 1) {
      const commission = store.commissions[index];
      if (commission.partnerId !== partnerId || commission.status !== 'unpaid') continue;
      amount += commission.amount;
      commission.status = 'paid';
    }

    partner.balance = 0;
    return { paid: roundMoney(amount) };
  });
}
