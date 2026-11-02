import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { AddonLevel } from './addons';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Журнал покупок аддона интеллекта.
 *
 * Отдельно от `payments`, потому что у этих строк две роли: книга выручки и
 * ключ идемпотентности вебхука. `payments.note` уже уникален, но платёж
 * создаётся после выдачи уровня; если процесс упадёт между этими шагами,
 * повторный вебхук не должен продлить аддон ещё раз. Поэтому сначала
 * фиксируется намерение (`pending`) с уникальным `note`, затем выдаётся уровень,
 * затем строка становится `granted`.
 *
 * Supabase (`intelligence_purchases`, миграция 072) + файловый fallback, как у
 * остальных сторов.
 */

const FILE_PATH =
  process.env.MONO_INTELLIGENCE_PURCHASES_STORE ||
  join(process.cwd(), 'data', 'intelligence-purchases.json');

const MAX_FILE_PURCHASES = 2000;

export type IntelligencePurchaseStatus = 'pending' | 'granted';

export interface IntelligencePurchase {
  id: string;
  accountId: string;
  level: AddonLevel;
  amountUsd: number;
  currency: string;
  provider: string;
  providerPaymentId?: string;
  /** Ключ идемпотентности: адрес счёта BlockBee. */
  note: string;
  status: IntelligencePurchaseStatus;
  expiresAt?: string;
  paymentId?: string;
  grantedAt?: string;
  createdAt: string;
}

export interface CreateIntelligencePurchaseInput {
  accountId: string;
  level: AddonLevel;
  amountUsd: number;
  provider: string;
  providerPaymentId?: string;
  note: string;
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFilePurchases(): IntelligencePurchase[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as IntelligencePurchase[]) : [];
  } catch (error) {
    console.warn(
      '[payments/intelligence-purchases] store is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

function writeFilePurchases(purchases: IntelligencePurchase[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(purchases, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

function mutate<T>(change: (purchases: IntelligencePurchase[]) => T): Promise<T> {
  const result = writeQueue.then(() => {
    const purchases = readFilePurchases();
    const value = change(purchases);
    writeFilePurchases(purchases.slice(-MAX_FILE_PURCHASES));
    return value;
  });
  writeQueue = result.catch(() => undefined);
  return result;
}

interface PurchaseRow {
  id: string;
  account_id: string;
  level: string;
  amount_usd: number | string;
  currency: string | null;
  provider: string;
  provider_payment_id: string | null;
  note: string;
  status: string;
  expires_at: string | null;
  payment_id: string | null;
  granted_at: string | null;
  created_at: string;
}

function purchaseFromRow(row: PurchaseRow): IntelligencePurchase {
  return {
    id: row.id,
    accountId: row.account_id,
    level: row.level === 'super-smart' ? 'super-smart' : 'mindful',
    amountUsd: Number(row.amount_usd) || 0,
    currency: row.currency || 'USD',
    provider: row.provider,
    providerPaymentId: row.provider_payment_id ?? undefined,
    note: row.note,
    status: row.status === 'granted' ? 'granted' : 'pending',
    expiresAt: row.expires_at ?? undefined,
    paymentId: row.payment_id ?? undefined,
    grantedAt: row.granted_at ?? undefined,
    createdAt: row.created_at,
  };
}

/**
 * Регистрирует намерение. `created=false` — тот же `note` уже есть (повторный
 * вебхук или гонка): вызывающая сторона должна прочитать существующую строку.
 */
export async function createPendingPurchase(
  input: CreateIntelligencePurchaseInput,
): Promise<{ purchase: IntelligencePurchase; created: boolean }> {
  const createdAt = new Date().toISOString();
  const purchase: IntelligencePurchase = {
    id: randomUUID(),
    accountId: input.accountId,
    level: input.level,
    amountUsd: Math.round(input.amountUsd * 100) / 100,
    currency: 'USD',
    provider: input.provider,
    providerPaymentId: input.providerPaymentId,
    note: input.note.slice(0, 1000),
    status: 'pending',
    createdAt,
  };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client
      .from('intelligence_purchases')
      .insert({
        id: purchase.id,
        account_id: purchase.accountId,
        level: purchase.level,
        amount_usd: purchase.amountUsd,
        currency: purchase.currency,
        provider: purchase.provider,
        provider_payment_id: purchase.providerPaymentId ?? null,
        note: purchase.note,
        status: purchase.status,
        created_at: purchase.createdAt,
      })
      .select('*')
      .maybeSingle();

    if (error) {
      // 23505 — тот же note уже записан. Это не ошибка, читаем существующую.
      if (error.code === '23505') {
        const existing = await findPurchaseByNote(purchase.note);
        if (existing) return { purchase: existing, created: false };
      }
      throw new Error(error.message);
    }

    return {
      purchase: data ? purchaseFromRow(data as PurchaseRow) : purchase,
      created: true,
    };
  }

  return mutate((purchases) => {
    const existing = purchases.find((item) => item.note === purchase.note);
    if (existing) return { purchase: existing, created: false };
    purchases.push(purchase);
    return { purchase, created: true };
  });
}

export async function findPurchaseByNote(note: string): Promise<IntelligencePurchase | null> {
  const trimmed = note.slice(0, 1000);
  if (!trimmed) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;

    const { data, error } = await client
      .from('intelligence_purchases')
      .select('*')
      .eq('note', trimmed)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? purchaseFromRow(data as PurchaseRow) : null;
  }

  return readFilePurchases().find((item) => item.note === trimmed) ?? null;
}

/** Фиксирует намерение срока до выдачи. Идемпотентно: первый победитель задаёт дату. */
export async function claimPurchaseExpiry(id: string, expiresAt: string): Promise<string> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client
      .from('intelligence_purchases')
      .update({ expires_at: expiresAt })
      .eq('id', id)
      .is('expires_at', null)
      .select('expires_at')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data?.expires_at) return String(data.expires_at);

    // Кто-то уже записал срок (параллельный вебхук) — используем его дату.
    const { data: current, error: readError } = await client
      .from('intelligence_purchases')
      .select('expires_at')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    return typeof current?.expires_at === 'string' ? current.expires_at : expiresAt;
  }

  return mutate((purchases) => {
    const found = purchases.find((item) => item.id === id);
    if (!found) return expiresAt;
    if (!found.expiresAt) found.expiresAt = expiresAt;
    return found.expiresAt ?? expiresAt;
  });
}

/** Фиксирует выданный срок. Вызывается после `setIntelligenceLevel`. */
export async function markPurchaseGranted(
  id: string,
  expiresAt: string,
  providerPaymentId?: string,
): Promise<void> {
  const grantedAt = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { error } = await client
      .from('intelligence_purchases')
      .update({
        status: 'granted',
        expires_at: expiresAt,
        granted_at: grantedAt,
        ...(providerPaymentId ? { provider_payment_id: providerPaymentId } : {}),
      })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  await mutate((purchases) => {
    const found = purchases.find((item) => item.id === id);
    if (!found) return;
    found.status = 'granted';
    found.expiresAt = expiresAt;
    found.grantedAt = grantedAt;
    if (providerPaymentId) found.providerPaymentId = providerPaymentId;
  });
}

/** Дописывает ссылку на строку выручки. Повтор вебхука дозапишет её, если не успела. */
export async function attachPurchasePayment(id: string, paymentId: string): Promise<void> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { error } = await client
      .from('intelligence_purchases')
      .update({ payment_id: paymentId })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  await mutate((purchases) => {
    const found = purchases.find((item) => item.id === id);
    if (found) found.paymentId = paymentId;
  });
}
