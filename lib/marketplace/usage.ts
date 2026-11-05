import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import type { MarketplaceUsageDto } from './api-types';

/**
 * Расход квоты агента за текущий месяц.
 *
 * Источник — `agent_runs` (миграция 081 добавила туда `account_id` и
 * `product_id`): прогон, который не привязан к покупке, квоте не принадлежит.
 * Поэтому считаем только строки этого аккаунта и этого товара.
 *
 * Возвращаем `null`, когда данных нет: база не настроена, таблица пуста или
 * запрос упал. Витрина в этом случае показывает лимит без прогресса. Это
 * осознанно fail-open: расход — только отображение, доступом управляет
 * `entitlements`, и падение счётчика не должно скрывать купленного агента.
 *
 * Период — календарный месяц UTC. Совпадает с окном, которое печатает
 * «N запусков в месяц» в тарифе, и не зависит от часового пояса клиента.
 */
export async function usedRunsThisMonth(
  accountId: string,
  productId: string,
  now: number = Date.now(),
): Promise<MarketplaceUsageDto | null> {
  if (!accountId || !productId) return null;
  if (!(await isSupabaseReady())) return null;

  const client = serviceClient();
  if (!client) return null;

  const periodStart = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1));

  try {
    const { count, error } = await client
      .from('agent_runs')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .eq('product_id', productId)
      .gte('created_at', periodStart.toISOString());

    if (error) return null;

    return {
      usedRuns: typeof count === 'number' && count > 0 ? count : 0,
      // Лимит подставляет вызывающий: он уже прочитал `tier.limits`, и читать
      // тариф второй раз внутри счётчика значило бы сделать два источника правды.
      limitRuns: null,
      periodStart: periodStart.toISOString(),
    };
  } catch {
    return null;
  }
}
