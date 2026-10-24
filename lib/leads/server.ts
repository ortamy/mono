import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * Заявки из виджета. Раньше self-serve заявки жили только в Telegram и
 * tmp-demo-leads/leads.jsonl — в админке их не было. Теперь каждая заявка
 * сохраняется в Supabase (`leads`) или, пока миграция не выполнена, в
 * data/leads.json. Telegram остаётся уведомлением, но перестаёт быть
 * единственным местом, где живёт заявка.
 *
 * Функция не должна ронять выдачу заявки клиенту: вызывающий код оборачивает
 * её в try/catch. Потеря заявки в базе неприятна, но молчание формы — хуже.
 */

const FILE_PATH = process.env.MONO_LEADS_STORE || join(process.cwd(), 'data', 'leads.json');

export type LeadStatus = 'new' | 'contacted' | 'booked' | 'won' | 'lost';

export interface LeadInput {
  accountId?: string | null;
  clientName?: string | null;
  name: string;
  phone: string;
  service?: string;
  goal?: string;
  visitDate?: string;
  source?: string;
  payload?: Record<string, unknown>;
}

export interface AdminLead {
  id: string;
  accountId: string | null;
  clientName: string | null;
  name: string;
  phone: string;
  service: string | null;
  goal: string | null;
  visitDate: string | null;
  source: string;
  status: LeadStatus;
  notes: string | null;
  createdAt: string;
}

interface LeadRow {
  id: string;
  account_id: string | null;
  client_name: string | null;
  name: string;
  phone: string;
  service: string | null;
  goal: string | null;
  visit_date: string | null;
  source: string;
  status: LeadStatus;
  notes: string | null;
  created_at: string;
}

let writeQueue: Promise<unknown> = Promise.resolve();
let seedPromise: Promise<void> | null = null;

/**
 * Первый запуск после миграции: переносит локальные leads.json в Supabase,
 * чтобы тестовые/ранее полученные заявки не потерялись при переключении стора.
 */
async function seedLeadsFromFileOnce(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const client = serviceClient();
      if (!client) return;
      const { count, error } = await client.from('leads').select('id', { count: 'exact', head: true });
      if (error) throw new Error(error.message);
      if ((count ?? 0) > 0) return;

      const file = readFileLeads();
      if (!file.length) return;

      const { error: insertError } = await client.from('leads').upsert(
        file.map((lead) => ({
          id: lead.id,
          account_id: lead.accountId,
          client_name: lead.clientName,
          name: lead.name,
          phone: lead.phone,
          service: lead.service,
          goal: lead.goal,
          visit_date: lead.visitDate,
          source: lead.source,
          status: lead.status,
          notes: lead.notes,
          created_at: lead.createdAt,
        })),
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (insertError) throw new Error(insertError.message);
    } catch (error) {
      console.warn('[leads] Supabase seed failed:', error instanceof Error ? error.message : error);
      seedPromise = null;
    }
  })();

  return seedPromise;
}

function readFileLeads(): AdminLead[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8'));
    return Array.isArray(parsed) ? (parsed as AdminLead[]) : [];
  } catch (error) {
    console.warn('[leads] store is not readable:', error instanceof Error ? error.message : error);
    return [];
  }
}

function writeFileLeads(leads: AdminLead[]): void {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(leads, null, 2)}\n`, 'utf8');
  renameSync(tempPath, FILE_PATH);
}

function mapRow(row: LeadRow): AdminLead {
  return {
    id: row.id,
    accountId: row.account_id,
    clientName: row.client_name,
    name: row.name,
    phone: row.phone,
    service: row.service,
    goal: row.goal,
    visitDate: row.visit_date,
    source: row.source,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export async function saveLead(input: LeadInput): Promise<AdminLead> {
  const base = {
    account_id: input.accountId ?? null,
    client_name: input.clientName ?? null,
    name: input.name.slice(0, 255),
    phone: input.phone.slice(0, 50),
    service: input.service?.slice(0, 255) || null,
    goal: input.goal?.slice(0, 300) || null,
    visit_date: input.visitDate?.slice(0, 40) || null,
    source: input.source || 'widget',
    status: 'new' as LeadStatus,
    payload: input.payload ?? null,
  };

  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');
    const { data, error } = await client.from('leads').insert(base).select('*').single();
    if (error) throw new Error(error.message);
    return mapRow(data as LeadRow);
  }

  const lead: AdminLead = {
    id: randomUUID(),
    accountId: base.account_id,
    clientName: base.client_name,
    name: base.name,
    phone: base.phone,
    service: base.service,
    goal: base.goal,
    visitDate: base.visit_date,
    source: base.source,
    status: 'new',
    notes: null,
    createdAt: new Date().toISOString(),
  };

  const task = writeQueue.then(() => {
    const leads = readFileLeads();
    leads.push(lead);
    writeFileLeads(leads.slice(-5000));
  });
  writeQueue = task.catch(() => undefined);
  await task;
  return lead;
}

export async function listLeads(limit = 100): Promise<AdminLead[]> {
  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('leads')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return ((data || []) as LeadRow[]).map(mapRow);
  }

  return readFileLeads()
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, limit);
}

/** Новые заявки за последние N часов — для блока «Требует внимания». */
export async function countNewLeads(hours = 24): Promise<number> {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) return 0;
    const { count, error } = await client
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', since);
    if (error) return 0;
    return count ?? 0;
  }

  return readFileLeads().filter((lead) => lead.createdAt >= since).length;
}
