import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Оценки ответов консьержа (👍/👎) для кабинета.
 *
 * До этого модуля таблица `widget_feedback` (миграция 010) читалась только
 * внутри промпта агента: клиент не видел, какие ответы нравятся, а какие нет.
 * Здесь — узкий серверный срез по одному аккаунту.
 *
 * `null` означает «таблицы ещё нет / прочитать не удалось» — вызывающий код
 * обязан показать пустое состояние, а не нули. Ноль оценок и отсутствие
 * телеметрии — разные вещи, и смешивать их в кабинете нельзя.
 */

export interface WidgetFeedbackSummary {
  up: number;
  down: number;
  total: number;
}

interface FeedbackRow {
  rating: 'up' | 'down';
}

export async function feedbackSince(
  clientId: string,
  sinceIso: string,
): Promise<WidgetFeedbackSummary | null> {
  try {
    if (!(await isSupabaseReady())) return null;
    const client = serviceClient();
    if (!client) return null;

    const { data, error } = await client
      .from('widget_feedback')
      .select('rating')
      .eq('client_id', clientId)
      .gte('created_at', sinceIso)
      .limit(10_000);

    if (error) {
      if (/42P01|does not exist|Could not find the table|schema cache/i.test(error.message)) {
        return null;
      }
      console.warn('[widget-feedback] read failed:', error.message);
      return null;
    }

    const rows = (data || []) as FeedbackRow[];
    let up = 0;
    let down = 0;
    for (const row of rows) {
      if (row.rating === 'up') up += 1;
      else if (row.rating === 'down') down += 1;
    }

    return { up, down, total: up + down };
  } catch (error) {
    console.warn(
      '[widget-feedback] read failed:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
