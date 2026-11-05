import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import { isAmountSufficient } from './plans';
import { aeoServicePlanById, type AeoServicePlanId } from './service-plans';

/**
 * Гостевые счета AEO (Starter $199 / Pro $499).
 *
 * Зачем отдельный стор, а не `payment_intents`:
 *  - интент — это счёт у провайдера, он нужен вебхуку и cron-сверке;
 *  - сессия — это заявка и операционный заказ: email, сайт, балл аудита,
 *    статус, публичный токен для поллинга.
 *
 * В `payments` разовые услуги не пишем: книга выручки считает MRR по тарифам, и
 * `payments.plan` имеет check только на подписочные SKU. Операционный учёт —
 * здесь; интеграция в общую выручку — отдельная задача.
 *
 * Хранилище — Supabase (миграция 095) с файловым fallback, как у остальных
 * сторов проекта. Если Supabase настроен, а таблицы нет, операции падают
 * `CheckoutStorageError`: тихо уходить в файл нельзя, иначе интенты (Supabase)
 * и сессии (файл) разъедутся и вебхук не найдёт заявку.
 */

const FILE_PATH =
  process.env.MONO_CHECKOUT_STORE || join(process.cwd(), 'data', 'aeo-checkout-sessions.json');

/** Счёт живёт 30 минут — тот же TTL, что у интента (`INTENT_TTL_MINUTES`). */
export const CHECKOUT_TTL_MINUTES = 30;

/** Сколько сессий держим в файловом сторе: сверка и админка смотрят свежие. */
const MAX_FILE_SESSIONS = 2000;

export type CheckoutStatus = 'open' | 'pending' | 'paid' | 'underpaid' | 'expired';

export type CheckoutLang = 'ru' | 'en';

export const CHECKOUT_STATUSES: readonly CheckoutStatus[] = [
  'open',
  'pending',
  'paid',
  'underpaid',
  'expired',
];

export interface CheckoutSession {
  id: string;
  /**
   * SHA-256 публичного токена. Сырой токен знает только браузер, который его
   * получил; в БД его нет — утечка дампа не даёт поллинг чужих счетов.
   */
  publicTokenHash: string;
  email: string;
  planId: AeoServicePlanId;
  amountUsd: number;
  auditUrl: string | null;
  auditScore: number | null;
  lang: CheckoutLang;
  status: CheckoutStatus;
  coin: string;
  addressIn: string;
  intentId: string | null;
  provider: string;
  providerPaymentId: string | null;
  paidAmountUsd: number | null;
  /** На будущее: выдача кабинета/доступа. На MVP всегда null. */
  accountId: string | null;
  fulfilledAt: string | null;
  /** На будущее: письмо-чек. На MVP email не отправляем (решение заказчика). */
  emailSentAt: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  lastCheckedAt: string | null;
}

export interface CreateCheckoutInput {
  id: string;
  publicTokenHash: string;
  email: string;
  planId: AeoServicePlanId;
  amountUsd: number;
  auditUrl?: string | null;
  auditScore?: number | null;
  lang?: CheckoutLang;
  coin: string;
  addressIn: string;
  ttlMinutes?: number;
}

/** Ошибка хранилища: роут отвечает 503, а не «счёт создан, но нигде не записан». */
export class CheckoutStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CheckoutStorageError';
  }
}

function storageError(error: { message?: string; code?: string }): CheckoutStorageError {
  const message = error.message || 'Не удалось прочитать хранилище счетов';
  if (error.code === '42P01' || /does not exist|schema cache/i.test(message)) {
    return new CheckoutStorageError(
      `${message} — выполните supabase/migrations/095_aeo_checkout.sql`,
    );
  }
  return new CheckoutStorageError(message);
}

export function isCheckoutStatus(value: unknown): value is CheckoutStatus {
  return typeof value === 'string' && (CHECKOUT_STATUSES as readonly string[]).includes(value);
}

/* -------------------------------------------------------------------------- */
/* Публичный токен и маска email                                              */
/* -------------------------------------------------------------------------- */

/** Непрозрачный токен для поллинга. Сырой токен отдаётся один раз из /start. */
export function createCheckoutToken(): { token: string; hash: string } {
  const token = `ct_${randomBytes(32).toString('base64url')}`;
  return { token, hash: hashCheckoutToken(token) };
}

export function hashCheckoutToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Маска email для статуса: `client@example.com` → `c***@example.com`.
 *
 * Полный адрес в браузер не возвращаем: статус читает тот, у кого токен, но
 * токен может утечь через историю/логи, а email — PII.
 */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

/* -------------------------------------------------------------------------- */
/* Файловый fallback                                                          */
/* -------------------------------------------------------------------------- */

let writeQueue: Promise<unknown> = Promise.resolve();

function readFileSessions(): CheckoutSession[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as CheckoutSession[]) : [];
  } catch (error) {
    console.warn(
      '[payments/checkout] store is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

function writeFileSessions(sessions: CheckoutSession[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(sessions, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

function mutate<T>(change: (sessions: CheckoutSession[]) => T): Promise<T> {
  const result = writeQueue.then(() => {
    const sessions = readFileSessions();
    const value = change(sessions);
    writeFileSessions(sessions.slice(-MAX_FILE_SESSIONS));
    return value;
  });
  writeQueue = result.catch(() => undefined);
  return result;
}

/* -------------------------------------------------------------------------- */
/* Supabase row mapping                                                       */
/* -------------------------------------------------------------------------- */

interface CheckoutRow {
  id: string;
  public_token_hash: string;
  email: string;
  plan: string;
  amount_usd: number | string;
  audit_url: string | null;
  audit_score: number | null;
  lang: string;
  status: string;
  coin: string;
  address_in: string;
  intent_id: string | null;
  provider: string;
  provider_payment_id: string | null;
  paid_amount_usd: number | string | null;
  account_id: string | null;
  fulfilled_at: string | null;
  email_sent_at: string | null;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  last_checked_at: string | null;
}

function sessionFromRow(row: CheckoutRow): CheckoutSession {
  return {
    id: row.id,
    publicTokenHash: row.public_token_hash,
    email: row.email,
    planId: row.plan as AeoServicePlanId,
    amountUsd: Number(row.amount_usd) || 0,
    auditUrl: row.audit_url ?? null,
    auditScore: typeof row.audit_score === 'number' ? row.audit_score : null,
    lang: row.lang === 'en' ? 'en' : 'ru',
    status: isCheckoutStatus(row.status) ? row.status : 'open',
    coin: row.coin,
    addressIn: row.address_in,
    intentId: row.intent_id ?? null,
    provider: row.provider || 'blockbee',
    providerPaymentId: row.provider_payment_id ?? null,
    paidAmountUsd:
      row.paid_amount_usd === null || row.paid_amount_usd === undefined
        ? null
        : Number(row.paid_amount_usd),
    accountId: row.account_id ?? null,
    fulfilledAt: row.fulfilled_at ?? null,
    emailSentAt: row.email_sent_at ?? null,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    paidAt: row.paid_at ?? null,
    lastCheckedAt: row.last_checked_at ?? null,
  };
}

function sessionToRow(session: CheckoutSession): Record<string, unknown> {
  return {
    id: session.id,
    public_token_hash: session.publicTokenHash,
    email: session.email,
    plan: session.planId,
    amount_usd: session.amountUsd,
    audit_url: session.auditUrl,
    audit_score: session.auditScore,
    lang: session.lang,
    status: session.status,
    coin: session.coin,
    address_in: session.addressIn,
    intent_id: session.intentId,
    provider: session.provider,
    provider_payment_id: session.providerPaymentId,
    paid_amount_usd: session.paidAmountUsd,
    account_id: session.accountId,
    fulfilled_at: session.fulfilledAt,
    email_sent_at: session.emailSentAt,
    created_at: session.createdAt,
    expires_at: session.expiresAt,
    paid_at: session.paidAt,
    last_checked_at: session.lastCheckedAt,
  };
}

/* -------------------------------------------------------------------------- */
/* CRUD                                                                       */
/* -------------------------------------------------------------------------- */

/** Регистрирует заявку и выданный адрес. Ошибка записи отменяет показ адреса. */
export async function createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSession> {
  const createdAt = new Date();
  const expiresAt = new Date(
    createdAt.getTime() + (input.ttlMinutes ?? CHECKOUT_TTL_MINUTES) * 60_000,
  ).toISOString();

  const session: CheckoutSession = {
    id: input.id,
    publicTokenHash: input.publicTokenHash,
    email: input.email,
    planId: input.planId,
    amountUsd: input.amountUsd,
    auditUrl: input.auditUrl ?? null,
    auditScore: typeof input.auditScore === 'number' ? input.auditScore : null,
    lang: input.lang ?? 'ru',
    status: 'open',
    coin: input.coin,
    addressIn: input.addressIn,
    intentId: null,
    provider: 'blockbee',
    providerPaymentId: null,
    paidAmountUsd: null,
    accountId: null,
    fulfilledAt: null,
    emailSentAt: null,
    createdAt: createdAt.toISOString(),
    expiresAt,
    paidAt: null,
    lastCheckedAt: null,
  };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CheckoutStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_checkout_sessions')
      .insert(sessionToRow(session))
      .select('*')
      .single();

    if (error) throw storageError(error);
    return sessionFromRow(data as CheckoutRow);
  }

  await mutate((sessions) => {
    sessions.push(session);
  });
  return session;
}

export async function findCheckoutByPublicToken(token: string): Promise<CheckoutSession | null> {
  if (!token) return null;
  const hash = hashCheckoutToken(token);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CheckoutStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_checkout_sessions')
      .select('*')
      .eq('public_token_hash', hash)
      .maybeSingle();
    if (error) throw storageError(error);
    return data ? sessionFromRow(data as CheckoutRow) : null;
  }

  return readFileSessions().find((item) => item.publicTokenHash === hash) ?? null;
}

export async function findCheckoutById(id: string): Promise<CheckoutSession | null> {
  if (!id) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CheckoutStorageError('Supabase не настроен');

    const { data, error } = await client
      .from('aeo_checkout_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    // Ошибку не глотаем: в вебхуке «не найдено» означало бы «платёж не наш»,
    // и BlockBee получил бы *ok* вместо повтора после применения миграции.
    if (error) throw storageError(error);
    return data ? sessionFromRow(data as CheckoutRow) : null;
  }

  return readFileSessions().find((item) => item.id === id) ?? null;
}

/** Связка с интентом. Best-effort: вебхук найдёт сессию и по токену. */
export async function attachCheckoutIntent(id: string, intentId: string): Promise<void> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CheckoutStorageError('Supabase не настроен');

    const { error } = await client
      .from('aeo_checkout_sessions')
      .update({ intent_id: intentId })
      .eq('id', id);
    if (error) throw storageError(error);
    return;
  }

  await mutate((sessions) => {
    const found = sessions.find((item) => item.id === id);
    if (found) found.intentId = intentId;
  });
}

/* -------------------------------------------------------------------------- */
/* Переходы статуса                                                           */
/* -------------------------------------------------------------------------- */

interface CheckoutPatch {
  paidAt?: string;
  paidAmountUsd?: number;
  providerPaymentId?: string;
  lastCheckedAt?: string;
}

/**
 * CAS-переход: обновляет строку только если её текущий статус в `from`.
 *
 * Возвращает null, если строку уже перевели (вебхук и cron пришли одновременно)
 * или она не найдена. Это и есть защита от второго письма/второй оплаты.
 */
async function updateCheckout(
  id: string,
  from: CheckoutStatus[],
  to: CheckoutStatus,
  patch: CheckoutPatch = {},
): Promise<CheckoutSession | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new CheckoutStorageError('Supabase не настроен');

    const row: Record<string, unknown> = { status: to };
    if (patch.paidAt) row.paid_at = patch.paidAt;
    if (typeof patch.paidAmountUsd === 'number') row.paid_amount_usd = patch.paidAmountUsd;
    if (patch.providerPaymentId) row.provider_payment_id = patch.providerPaymentId;
    if (patch.lastCheckedAt) row.last_checked_at = patch.lastCheckedAt;

    const { data, error } = await client
      .from('aeo_checkout_sessions')
      .update(row)
      .eq('id', id)
      .in('status', from)
      .select('*');

    if (error) throw storageError(error);
    const first = Array.isArray(data) ? data[0] : data;
    return first ? sessionFromRow(first as CheckoutRow) : null;
  }

  return mutate((sessions) => {
    const found = sessions.find((item) => item.id === id);
    if (!found || !from.includes(found.status)) return null;

    found.status = to;
    if (patch.paidAt) found.paidAt = patch.paidAt;
    if (typeof patch.paidAmountUsd === 'number') found.paidAmountUsd = patch.paidAmountUsd;
    if (patch.providerPaymentId) found.providerPaymentId = patch.providerPaymentId;
    if (patch.lastCheckedAt) found.lastCheckedAt = patch.lastCheckedAt;

    return { ...found };
  });
}

/** Мемпул: BlockBee увидел транзакцию, но подтверждений ещё нет. */
export async function markCheckoutPending(id: string): Promise<CheckoutSession | null> {
  return updateCheckout(id, ['open'], 'pending', { lastCheckedAt: new Date().toISOString() });
}

/** Счёт истёк по таймеру. Поздняя оплата всё равно будет принята в settle. */
export async function expireCheckout(id: string): Promise<CheckoutSession | null> {
  return updateCheckout(id, ['open', 'pending'], 'expired', {
    lastCheckedAt: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* Settlement гостевого платежа                                               */
/* -------------------------------------------------------------------------- */

export interface GuestSettlementInput {
  sessionId: string;
  planId: AeoServicePlanId;
  addressIn: string;
  receivedUsd: number;
  providerPaymentId: string;
  paidAt: string;
}

export type GuestSettlement =
  | { result: 'paid'; session: CheckoutSession; late: boolean }
  | { result: 'underpaid'; session: CheckoutSession; late: boolean }
  | { result: 'duplicate'; session: CheckoutSession | null }
  | { result: 'mismatch' | 'not_found' | 'skipped'; session: CheckoutSession | null };

/**
 * Единственная точка превращения гостевого платежа в статус заявки.
 *
 * Вызывается из вебхука и cron-сверки. Никаких аккаунтов/`payments`: MVP
 * фиксирует оплаченный заказ, выдачу доступа добавляем отдельным шагом.
 */
export async function settleGuestCheckout(
  input: GuestSettlementInput,
): Promise<GuestSettlement> {
  const session = await findCheckoutById(input.sessionId);
  if (!session) return { result: 'not_found', session: null };

  // Адрес и SKU сверяем с серверной записью, а не с телом вебхука: подпись
  // доказывает отправителя, но не то, что платёж относится к этой заявке.
  if (session.addressIn !== input.addressIn || session.planId !== input.planId) {
    return { result: 'mismatch', session };
  }

  if (session.status === 'paid' || session.status === 'underpaid') {
    return { result: 'duplicate', session };
  }

  if (!Number.isFinite(input.receivedUsd)) {
    return { result: 'skipped', session };
  }

  const late = session.status === 'expired';
  const enough = isAmountSufficient(input.receivedUsd, session.amountUsd);
  const nextStatus: CheckoutStatus = enough ? 'paid' : 'underpaid';

  const updated = await updateCheckout(session.id, ['open', 'pending', 'expired'], nextStatus, {
    paidAt: input.paidAt,
    paidAmountUsd: Math.round(input.receivedUsd * 100) / 100,
    providerPaymentId: input.providerPaymentId.slice(0, 200),
    lastCheckedAt: new Date().toISOString(),
  });

  if (!updated) {
    const latest = await findCheckoutById(session.id);
    if (latest && (latest.status === 'paid' || latest.status === 'underpaid')) {
      return { result: 'duplicate', session: latest };
    }
    return { result: 'skipped', session: latest };
  }

  return enough
    ? { result: 'paid', session: updated, late }
    : { result: 'underpaid', session: updated, late };
}

/** Название пакета для статуса/уведомлений; fallback — сам id. */
export function checkoutPlanTitle(planId: AeoServicePlanId): string {
  return aeoServicePlanById(planId)?.title ?? planId;
}
