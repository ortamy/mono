import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Журнал действий администратора: кто, что и когда изменил.
 *
 * Сейчас это одна из немногих записей, которые нельзя восстановить из
 * аккаунта: смена тарифа перезаписывает plan, и без audit log предыдущее
 * значение теряется. Ошибка записи журнала не отменяет само действие.
 */

const FILE_PATH = process.env.MONO_ADMIN_ACTIONS_STORE || join(process.cwd(), 'data', 'admin-actions.json');

export interface AdminActionInput {
  actor: string;
  action: string;
  entityType?: string;
  entityId?: string;
  details?: Record<string, unknown>;
}

function appendFileAction(input: AdminActionInput): void {
  try {
    mkdirSync(dirname(FILE_PATH), { recursive: true });
    const existing = existsSync(FILE_PATH)
      ? (JSON.parse(readFileSync(FILE_PATH, 'utf8')) as unknown[])
      : [];
    const actions = Array.isArray(existing) ? existing : [];
    actions.push({
      id: randomUUID(),
      ...input,
      createdAt: new Date().toISOString(),
    });
    const tempPath = `${FILE_PATH}.tmp`;
    writeFileSync(tempPath, `${JSON.stringify(actions.slice(-5000), null, 2)}\n`, 'utf8');
    renameSync(tempPath, FILE_PATH);
  } catch (error) {
    console.warn('[audit] action write failed:', error instanceof Error ? error.message : error);
  }
}

export async function logAdminAction(input: AdminActionInput): Promise<void> {
  try {
    if (await isSupabaseReady()) {
      const client = serviceClient();
      if (client) {
        const { error } = await client.from('admin_actions').insert({
          actor: input.actor,
          action: input.action,
          entity_type: input.entityType || null,
          entity_id: input.entityId || null,
          details: input.details || null,
        });
        if (error) throw new Error(error.message);
        return;
      }
    }

    appendFileAction(input);
  } catch (error) {
    // Журнал не должен ломать бизнес-действие: пишем в консоль и идём дальше.
    console.warn('[audit] action log failed:', error instanceof Error ? error.message : error);
  }
}
