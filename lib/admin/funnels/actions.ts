import { logAdminAction } from '@/lib/admin/audit';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Действия воронки.
 *
 * Пока одно и только одно: «аудит выдан». Это единственный ручной факт в
 * системе — оператор отмечает его после сдачи отчёта. Отметка живёт отдельной
 * функцией, а не UPDATE в UI, чтобы её нельзя было сделать дважды и чтобы она
 * попадала в `admin_actions`: повторная доставка одного отчёта — тоже факт,
 * который должен быть виден в аудите.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FulfillFailure = 'bad-id' | 'storage' | 'not-found' | 'already-fulfilled' | 'wrong-status';

export interface FulfillResult {
  ok: boolean;
  fulfilledAt?: string;
  reason?: FulfillFailure;
}

/**
 * Отметить гостевой AEO-счёт выполненным.
 *
 * Обновление через `.is('fulfilled_at', null)` — это compare-and-set: два
 * оператора, нажавшие кнопку одновременно, не создадут вторую отметку и
 * второй audit-лог. Статус тоже сверяется на сервере: выполнением нельзя
 * закрыть неоплаченный счёт.
 */
export async function markAeoFulfilled(
  sessionId: string,
  actor: string,
  now: Date = new Date(),
): Promise<FulfillResult> {
  if (!UUID_RE.test(sessionId)) return { ok: false, reason: 'bad-id' };
  if (!(await isSupabaseReady())) return { ok: false, reason: 'storage' };

  const client = serviceClient();
  if (!client) return { ok: false, reason: 'storage' };

  const fulfilledAt = now.toISOString();
  const { data, error } = await client
    .from('aeo_checkout_sessions')
    .update({ fulfilled_at: fulfilledAt })
    .eq('id', sessionId)
    .eq('status', 'paid')
    .is('fulfilled_at', null)
    .select('id, fulfilled_at')
    .maybeSingle();

  if (error) {
    console.warn('[funnels] fulfill update failed:', error.message.slice(0, 200));
    return { ok: false, reason: 'storage' };
  }

  if (!data) {
    // Различаем «нет такого счёта», «уже отмечен» и «не оплачен»: сообщение
    // оператору должно объяснять, что произошло, а не просто «ошибка».
    const { data: current } = await client
      .from('aeo_checkout_sessions')
      .select('id, status, fulfilled_at')
      .eq('id', sessionId)
      .maybeSingle();

    if (!current) return { ok: false, reason: 'not-found' };
    if (current.fulfilled_at) return { ok: false, reason: 'already-fulfilled' };
    return { ok: false, reason: 'wrong-status' };
  }

  await logAdminAction({
    actor,
    action: 'aeo_fulfilled',
    entityType: 'aeo_checkout_session',
    entityId: sessionId,
    details: { fulfilledAt },
  });

  return { ok: true, fulfilledAt };
}
