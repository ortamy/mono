import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import type { PaidPlan, PaymentMethod } from './types';

/**
 * Платежи за тариф. Пишутся в Supabase (`payments`) или в data/payments.json,
 * пока миграция не выполнена.
 *
 * Даже без платёжного провайдера это важнее, чем кажется: без записи платежа
 * нельзя понять, когда и за сколько клиент активировал тариф, и нельзя
 * построить MRR. Поэтому активация тарифа всегда создаёт строку платежа.
 */

const FILE_PATH = process.env.MONO_PAYMENTS_STORE || join(process.cwd(), 'data', 'payments.json');

export interface PaymentInput {
  accountId: string;
  plan: PaidPlan;
  amount: number;
  currency?: string;
  paidAt: string;
  method: PaymentMethod;
  note?: string;
  createdBy?: string;
  /**
   * Провенанс криптоплатежа: каким шлюзом пришёл и его идентификатор.
   * Необязательные — ручной перевод их не имеет, а колонки в БД допускают null.
   */
  provider?: string;
  providerPaymentId?: string;
  /** Сколько реально пришло после комиссии шлюза (например, 48.51 из 49). */
  valueForwarded?: number;
}

export interface AdminPayment extends PaymentInput {
  id: string;
  currency: string;
  createdAt: string;
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFilePayments(): AdminPayment[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as AdminPayment[]) : [];
  } catch (error) {
    console.warn('[payments] store is not readable:', error instanceof Error ? error.message : error);
    return [];
  }
}

function writeFilePayments(payments: AdminPayment[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(payments, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

export async function createPayment(input: PaymentInput): Promise<AdminPayment> {
  const currency = input.currency || 'USD';

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client
      .from('payments')
      .insert({
        account_id: input.accountId,
        plan: input.plan,
        amount: input.amount,
        currency,
        paid_at: input.paidAt,
        method: input.method,
        note: input.note?.slice(0, 1000) || null,
        created_by: input.createdBy?.slice(0, 120) || null,
        // Провенанс: без этих полей в книге выручки криптоплатёж не отличить от
        // ручного перевода, а сверку с блокчейном приходится делать по памяти.
        provider: input.provider?.slice(0, 40) || null,
        provider_payment_id: input.providerPaymentId?.slice(0, 200) || null,
        value_forwarded: Number.isFinite(input.valueForwarded) ? input.valueForwarded : null,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);

    return {
      id: (data as { id: string }).id,
      accountId: input.accountId,
      plan: input.plan,
      amount: input.amount,
      currency,
      paidAt: input.paidAt,
      method: input.method,
      note: input.note,
      createdBy: input.createdBy,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      valueForwarded: input.valueForwarded,
      createdAt: (data as { created_at: string }).created_at,
    };
  }

  const payment: AdminPayment = {
    ...input,
    id: randomUUID(),
    currency,
    createdAt: new Date().toISOString(),
  };

  const task = writeQueue.then(() => {
    const payments = readFilePayments();
    payments.push(payment);
    writeFilePayments(payments.slice(-5000));
  });
  writeQueue = task.catch(() => undefined);
  await task;
  return payment;
}

/**
 * Платёж по заметке — проверка идемпотентности перед записью.
 *
 * Заметка у криптоплатежей равна идентификатору счёта у провайдера, поэтому
 * «уже есть» однозначно означает «этот платёж обработан». Ошибку чтения не
 * глотаем: не зная, обработан ли платёж, вызывающая сторона должна выбрать
 * повтор, а не молча записать второй и включить тариф дважды.
 */
export async function findPaymentByNote(note: string): Promise<{ id: string } | null> {
  const trimmed = note.slice(0, 1000);
  if (!trimmed) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client
      .from('payments')
      .select('id')
      .eq('note', trimmed)
      .limit(1);

    if (error) throw new Error(error.message);

    const row = Array.isArray(data) ? data[0] : null;
    return row && typeof (row as { id?: unknown }).id === 'string'
      ? { id: (row as { id: string }).id }
      : null;
  }

  const payment = readFilePayments().find((item) => item.note === trimmed);
  return payment ? { id: payment.id } : null;
}
