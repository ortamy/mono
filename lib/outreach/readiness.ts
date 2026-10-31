import { serviceClient, supabaseConfigured } from '@/lib/store/supabase';

/**
 * Проверка, что миграция 044 применена.
 *
 * `storageMode()` отвечает только за базовые таблицы (`accounts`): Supabase
 * может быть настроен и «готов», а новых колонок ещё нет. Скрипт, который
 * вставит черновик с `dedupe_key` в такую базу, получит 400 и непонятную
 * ошибку. Поэтому проверяем ровно то, что нужно шагу.
 */

export interface OutreachSchemaStatus {
  ok: boolean;
  problems: string[];
}

const MIGRATION_HINT = 'Примените supabase/migrations/044_outreach_mvp.sql';

export async function checkOutreachSchema(options: { needDedupe: boolean }): Promise<OutreachSchemaStatus> {
  if (!supabaseConfigured()) {
    return { ok: false, problems: ['SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы'] };
  }

  const client = serviceClient();
  if (!client) return { ok: false, problems: ['Supabase client не создан'] };

  const problems: string[] = [];

  const prospects = await client.from('outreach_prospects').select('id').limit(1);
  if (prospects.error) {
    problems.push(`outreach_prospects: ${prospects.error.message}`);
  }

  if (options.needDedupe) {
    const queue = await client.from('action_queue').select('dedupe_key').limit(1);
    if (queue.error) {
      problems.push(`action_queue.dedupe_key: ${queue.error.message}`);
    }
  }

  return {
    ok: problems.length === 0,
    problems: problems.map((problem) => `${problem}. ${MIGRATION_HINT}`),
  };
}
