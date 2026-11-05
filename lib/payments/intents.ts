import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { isMarketplaceTier, type MarketplaceTier } from '@/lib/marketplace/types';
import { AGENT_SKU, type PaymentSku } from './sku';

/**
 * Открытые счета на оплату криптой — «намерения», а не платежи.
 *
 * Зачем отдельная таблица, а не строка в `payments`: `payments` — это книга
 * выручки, её читает админка (`lib/admin/payments.ts`) для MRR и сводок. Если
 * класть туда неоплаченные счета, аналитика начнёт считать деньги, которых не
 * было. Здесь живёт только то, что нужно для сверки: какой адрес выдан, какому
 * аккаунту, на какой тариф и не истёк ли срок.
 *
 * Хранилище — Supabase (`payment_intents`, миграция 017) с файловым fallback,
 * как у остальных сторов проекта.
 */

const FILE_PATH =
  process.env.MONO_PAYMENT_INTENTS_STORE || join(process.cwd(), 'data', 'payment-intents.json');

/** Счёт живёт 30 минут: за это время клиент успевает оплатить, а адрес не «висит» вечно. */
export const INTENT_TTL_MINUTES = 30;

/** Сколько интентов держим в файловом сторе: сверка смотрит только свежие. */
const MAX_FILE_INTENTS = 2000;

/**
 * Минимальный остаток срока у счёта, который можно отдать повторно.
 *
 * Иначе клиент, переключивший тариф на десятой минуте, получил бы адрес с
 * таймером «1 минута» — платить в спешке и без нужды.
 */
export const MIN_REUSE_VALIDITY_MS = 10 * 60 * 1000;

export type IntentStatus = 'open' | 'paid' | 'expired' | 'underpaid';

export interface PaymentIntent {
  id: string;
  /** Токен счёта из callback-URL: по нему вебхук находит интент. */
  token: string;
  /** null — гостевой AEO-счёт: аккаунта ещё нет, есть только checkout-сессия. */
  accountId: string | null;
  /** Гостевая AEO-сессия; null у подписочных/аддон/агентских счетов. */
  checkoutId: string | null;
  planId: PaymentSku;
  /** Товар маркетплейса; null у тарифов/аддонов. */
  productId: string | null;
  /** Тариф маркетплейса; null у тарифов/аддонов. */
  tier: MarketplaceTier | null;
  /** Тикер BlockBee (`trc20_usdt`). */
  coin: string;
  /** Адрес, выданный провайдером на этот счёт. */
  addressIn: string;
  /** Сколько ждём в USD (цена тарифа). */
  amountUsd: number;
  status: IntentStatus;
  createdAt: string;
  expiresAt: string;
  settledAt?: string;
}

export interface CreateIntentInput {
  token: string;
  /** null — гостевой AEO-счёт. */
  accountId: string | null;
  /** Гостевая AEO-сессия. */
  checkoutId?: string | null;
  planId: PaymentSku;
  productId?: string | null;
  tier?: MarketplaceTier | null;
  coin: string;
  addressIn: string;
  amountUsd: number;
  ttlMinutes?: number;
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFileIntents(): PaymentIntent[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as PaymentIntent[]) : [];
  } catch (error) {
    console.warn(
      '[payments/intents] store is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

function writeFileIntents(intents: PaymentIntent[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(intents, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

function mutate<T>(change: (intents: PaymentIntent[]) => T): Promise<T> {
  const result = writeQueue.then(() => {
    const intents = readFileIntents();
    const value = change(intents);
    writeFileIntents(intents.slice(-MAX_FILE_INTENTS));
    return value;
  });
  writeQueue = result.catch(() => undefined);
  return result;
}

interface IntentRow {
  id: string;
  token: string;
  account_id: string | null;
  checkout_id?: string | null;
  plan: string;
  product_id?: string | null;
  tier?: string | null;
  coin: string;
  address_in: string;
  amount_usd: number | string;
  status: string;
  created_at: string;
  expires_at: string;
  settled_at: string | null;
}

function intentFromRow(row: IntentRow): PaymentIntent {
  return {
    id: row.id,
    token: row.token,
    accountId: row.account_id ?? null,
    checkoutId: typeof row.checkout_id === 'string' && row.checkout_id ? row.checkout_id : null,
    planId: (row.plan as PaymentSku) ?? 'start',
    productId: typeof row.product_id === 'string' && row.product_id ? row.product_id : null,
    tier: isMarketplaceTier(row.tier) ? row.tier : null,
    coin: row.coin,
    addressIn: row.address_in,
    amountUsd: Number(row.amount_usd) || 0,
    status: (row.status as IntentStatus) ?? 'open',
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    settledAt: row.settled_at ?? undefined,
  };
}

function intentToRow(intent: PaymentIntent): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id: intent.id,
    token: intent.token,
    account_id: intent.accountId,
    plan: intent.planId,
    coin: intent.coin,
    address_in: intent.addressIn,
    amount_usd: intent.amountUsd,
    status: intent.status,
    created_at: intent.createdAt,
    expires_at: intent.expiresAt,
    settled_at: intent.settledAt ?? null,
  };

  // Поля 082/095 добавляем только когда они реально нужны: база без миграции не
  // должна отвергать обычный счёт тарифа/аддона.
  if (intent.productId) row.product_id = intent.productId;
  if (intent.tier) row.tier = intent.tier;
  if (intent.checkoutId) row.checkout_id = intent.checkoutId;

  return row;
}

/** Регистрирует выданный адрес. Ошибка записи не должна отменять показ адреса клиенту. */
export async function createPaymentIntent(input: CreateIntentInput): Promise<PaymentIntent> {
  const createdAt = new Date();
  const intent: PaymentIntent = {
    id: randomUUID(),
    token: input.token,
    accountId: input.accountId,
    checkoutId: input.checkoutId ?? null,
    planId: input.planId,
    productId: input.productId ?? null,
    tier: input.tier ?? null,
    coin: input.coin,
    addressIn: input.addressIn,
    amountUsd: input.amountUsd,
    status: 'open',
    createdAt: createdAt.toISOString(),
    expiresAt: new Date(
      createdAt.getTime() + (input.ttlMinutes ?? INTENT_TTL_MINUTES) * 60_000,
    ).toISOString(),
  };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { error } = await client.from('payment_intents').insert(intentToRow(intent));
    // 23505 — тот же токен уже записан (двойной вызов create). Это не ошибка:
    // адрес и сумма у повторного запроса те же.
    if (error && error.code !== '23505') throw new Error(error.message);
    return intent;
  }

  await mutate((intents) => {
    if (!intents.some((item) => item.token === intent.token)) intents.push(intent);
  });
  return intent;
}

/** Интент по токену из callback-URL. */
export async function findIntentByToken(token: string): Promise<PaymentIntent | null> {
  if (!token) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;

    const { data, error } = await client
      .from('payment_intents')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? intentFromRow(data as IntentRow) : null;
  }

  return readFileIntents().find((item) => item.token === token) ?? null;
}

/**
 * Открытые счета, выданные раньше порога.
 *
 * Свежие не берём намеренно: у них вебхук ещё в пути, и сверка сходила бы за
 * провайдера в тот момент, когда он и так спешит.
 */
export async function listOpenIntents(olderThan: Date, limit = 50): Promise<PaymentIntent[]> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];

    const { data, error } = await client
      .from('payment_intents')
      .select('*')
      .eq('status', 'open')
      .lt('created_at', olderThan.toISOString())
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return ((data || []) as IntentRow[]).map(intentFromRow);
  }

  const threshold = olderThan.getTime();
  return readFileIntents()
    .filter((item) => item.status === 'open' && Date.parse(item.createdAt) < threshold)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .slice(0, limit);
}

/**
 * Интент по id: нужен checkout-у, чтобы отдать тот же адрес при повторном
 * открытии модалки. `order.payment_intent_id` — единственная безопасная связка:
 * переиспользование по `plan='agent'` отключено (разные товары/тарифы получили
 * бы один адрес).
 */
export async function findIntentById(id: string): Promise<PaymentIntent | null> {
  if (!id) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('payment_intents')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      if (/does not exist|schema cache/i.test(error.message)) return null;
      throw new Error(error.message);
    }
    return data ? intentFromRow(data as IntentRow) : null;
  }

  return readFileIntents().find((item) => item.id === id) ?? null;
}

/** Счёт, который можно отдать повторно: тот же аккаунт, тот же тариф, ещё не
 * оплачен и не истёк.
 *
 * Зачем: каждый вызов create создаёт новый forwarder-адрес у провайдера. Без
 * переиспользования переключение тарифов в модалке («Старт → Рост → Старт»)
 * тратит три адреса и упирается в rate-limit за десять секунд. Отдавать тот же
 * адрес безопасно: он принадлежит тому же аккаунту и выставлен на тот же тариф,
 * а клиент видит в модалке тот же QR.
 */
export async function findReusableIntent(
  accountId: string,
  planId: PaymentSku,
  maxAgeMs: number,
  options: { productId?: string | null; tier?: MarketplaceTier | null } = {},
): Promise<PaymentIntent | null> {
  /*
   * Агентские счета не переиспользуем. Иначе `plan = 'agent'` превратил бы
   * выбор «продукт A → продукт B» в один и тот же адрес: клиент оплатил бы A,
   * а система выдала B. До появления product_id/tier в интенте это самая
   * дешёвая и безопасная политика: новый клик — новый адрес.
   */
  if (planId === AGENT_SKU) return null;

  const threshold = new Date(Date.now() - maxAgeMs).toISOString();
  // Отдавать счёт, которому осталось две минуты, — значит показать клиенту
  // таймер «1 минута» и подтолкнуть его платить в спешке. Требуем запас.
  const minValidUntil = new Date(Date.now() + MIN_REUSE_VALIDITY_MS).toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;

    let query = client
      .from('payment_intents')
      .select('*')
      .eq('account_id', accountId)
      .eq('plan', planId)
      .eq('status', 'open')
      .gt('created_at', threshold)
      .gt('expires_at', minValidUntil);

    // Явный продукт/тариф — на будущее для не-агентских SKU с товарной привязкой.
    if (options.productId) query = query.eq('product_id', options.productId);
    if (options.tier) query = query.eq('tier', options.tier);

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : null;
    return row ? intentFromRow(row as IntentRow) : null;
  }

  const since = Date.parse(threshold);
  const validUntil = Date.parse(minValidUntil);
  const candidates = readFileIntents()
    .filter(
      (item) =>
        item.accountId === accountId &&
        item.planId === planId &&
        item.status === 'open' &&
        (!options.productId || item.productId === options.productId) &&
        (!options.tier || item.tier === options.tier) &&
        Date.parse(item.createdAt) > since &&
        Date.parse(item.expiresAt) > validUntil,
    )
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  return candidates[0] ?? null;
}

/** Закрывает интент. Ошибку записи глотаем: она не отменяет активацию тарифа. */
export async function closeIntent(id: string, status: IntentStatus): Promise<void> {
  const settledAt = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return;

    const { error } = await client
      .from('payment_intents')
      .update({ status, settled_at: settledAt })
      .eq('id', id);
    if (error) {
      console.warn('[payments/intents] close failed:', error.message);
    }
    return;
  }

  await mutate((intents) => {
    const found = intents.find((item) => item.id === id);
    if (!found) return;
    found.status = status;
    found.settledAt = settledAt;
  });
}
/* -------------------------------------------------------------------------- */
/* Админка: список счетов                                                     */
/* -------------------------------------------------------------------------- */

/** Сколько минут открытый счёт считаем «зависшим» и показываем админу. */
export const INTENT_ATTENTION_MINUTES = 30;

/**
 * Требует ли счёт человека.
 *
 * Два случая: недоплата (деньги пришли, но меньше цены тарифа — решение
 * принимать вручную) и открытый счёт, которому больше получаса (клиент начал
 * платить и не закончил; возможно, ждёт поддержки). `expired` и `paid` — факт,
 * а не задача: их показывает статус, но в блок внимания они не попадают.
 */
export function intentNeedsAttention(intent: PaymentIntent, now = Date.now()): boolean {
  if (intent.status === 'underpaid') return true;
  if (intent.status !== 'open') return false;

  const createdMs = Date.parse(intent.createdAt);
  if (!Number.isFinite(createdMs)) return false;
  return now - createdMs >= INTENT_ATTENTION_MINUTES * 60 * 1000;
}

/**
 * Счета для админского экрана криптоплатежей.
 *
 * До этого функция читалась только сверкой (`listOpenIntents`) и по одному
 * токену (`findIntentByToken`): статусы `underpaid`/`expired` не были видны
 * нигде, кроме Telegram. Недоплата — это деньги, которые уже пришли; не
 * увидеть её в админке значит потерять.
 */
export async function listIntentsForAdmin(limit = 200): Promise<PaymentIntent[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 1000);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];

    const { data, error } = await client
      .from('payment_intents')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) {
      console.warn('[payments/intents] admin list failed:', error.message);
      return [];
    }

    return ((data || []) as IntentRow[]).map(intentFromRow);
  }

  return readFileIntents()
    .slice(-safeLimit)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}
