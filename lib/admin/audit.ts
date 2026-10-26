import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient, supabaseConfigured } from '@/lib/store/supabase';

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

/** Строка журнала для аналитики: системные события и действия админа. */
export interface AdminActionRecord {
  id: string;
  actor: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

interface AdminActionRow {
  id: string;
  actor: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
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

/**
 * Системное событие для метрик: HITL, вызов LLM, скан парсера.
 *
 * Пишем только в Supabase и только если схема готова. В файловый audit-лог
 * такие события не попадают намеренно: он про действия администратора, а
 * токены/фолбэки — высокочастотный поток, который не должен раздувать
 * data/admin-actions.json и ломать тесты. Если базы нет, метрика честно
 * покажет ноль.
 */
export async function logSystemEvent(input: AdminActionInput): Promise<void> {
  try {
    if (!supabaseConfigured() || !(await isSupabaseReady())) return;
    const client = serviceClient();
    if (!client) return;

    const { error } = await client.from('admin_actions').insert({
      actor: input.actor,
      action: input.action,
      entity_type: input.entityType || null,
      entity_id: input.entityId || null,
      details: input.details || null,
    });
    if (error) throw new Error(error.message);
  } catch (error) {
    console.warn('[audit] system event log failed:', error instanceof Error ? error.message : error);
  }
}

/** Журнал действий для аналитики. Supabase, иначе файловый fallback. */
export async function listAdminActions(limit = 5000): Promise<AdminActionRecord[]> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];

    const { data, error } = await client
      .from('admin_actions')
      .select('id, actor, action, entity_type, entity_id, details, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.warn('[audit] actions read failed:', error.message);
      return [];
    }

    return ((data || []) as AdminActionRow[]).map((row) => ({
      id: row.id,
      actor: row.actor,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      details: row.details,
      createdAt: row.created_at,
    }));
  }

  try {
    if (!existsSync(FILE_PATH)) return [];
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    if (!Array.isArray(parsed)) return [];

    return (parsed as AdminActionRecord[])
      .filter(
        (row) =>
          row &&
          typeof row.id === 'string' &&
          typeof row.action === 'string' &&
          typeof row.createdAt === 'string',
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, limit);
  } catch (error) {
    console.warn('[audit] file actions read failed:', error instanceof Error ? error.message : error);
    return [];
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
