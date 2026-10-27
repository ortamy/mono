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

/** Найденный платёж в минимальном виде: вебхуку нужен только факт «уже есть». */
export interface FoundPayment {
  id: string;
}

/**
 * Есть ли уже платёж с такой заметкой.
 *
 * Нужен вебхуку Confirmo для идемпотентности: провайдер повторяет уведомление,
 * пока не получит 2xx, поэтому «уже обработано» нельзя определять по памяти
 * процесса — после рестарта тариф активировался бы второй раз, а платёж
 * задвоился. Заметка — единственный стабильный ключ, который у нас есть: id
 * платежа генерируем сами.
 */
export async function findPaymentByNote(note: string): Promise<FoundPayment | null> {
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

    // Ошибку не глотаем: не зная, обработан ли платёж, вызывающая сторона
    // должна выбрать повтор, а не молча записать второй.
    if (error) throw new Error(error.message);

    const row = Array.isArray(data) ? data[0] : null;
    return row && typeof (row as { id?: unknown }).id === 'string'
      ? { id: (row as { id: string }).id }
      : null;
  }

  const payment = readFilePayments().find((item) => item.note === trimmed);
  return payment ? { id: payment.id } : null;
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
