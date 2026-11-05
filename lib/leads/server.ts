import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { normalizePagePath } from './attribution';
import { isDemoLead } from './demo';
import { LeadError } from './errors';
import {
  isLeadSegment,
  normalizeAgentInterest,
  normalizeLeadSegment,
  normalizeSegmentSource,
  type LeadSegment,
  type LeadSegmentSource,
} from './segments';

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

/** Тот же формат, что у `landing_leads.id`: мусорный id не должен дойти до PostgREST. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  /** Маркер воронки: у виджета исторически 'widget'. */
  turnover?: string;
  /** Сегмент бизнеса (миграция 090); пустое значение станет `unknown`. */
  segment?: LeadSegment;
  /** Откуда сегмент: form | page | turnover | manual | import. */
  segmentSource?: LeadSegmentSource | null;
  /** Какой агент/направление интересует (slug каталога, ≤63 символов). */
  agentInterest?: string | null;
  /** Связь с каталогом; null — продукта ещё нет или лид не с витрины. */
  productId?: string | null;
  /** Pathname страницы, с которой ушла форма. */
  pagePath?: string | null;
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
  /** Сегмент бизнеса: smb | mid | enterprise | unknown (090). */
  segment: LeadSegment;
  /** Провенанс сегмента: form | page | turnover | manual | import (090). */
  segmentSource: LeadSegmentSource | null;
  /** Интерес к агенту/направлению (090). */
  agentInterest: string | null;
  /** id товара каталога, если slug найден (090). */
  productId: string | null;
  /** Pathname страницы, с которой ушла форма (090). */
  pagePath: string | null;
  status: LeadStatus;
  notes: string | null;
  createdAt: string;
  /** Служебные данные виджета: reference, idempotency_key, dialog_id. */
  payload?: Record<string, unknown> | null;
  /** true только у строки, созданной этим вызовом saveLeadIdempotent. */
  created?: boolean;
}

interface LeadRow {
  id: string;
  account_id: string | null;
  client_name: string | null;
  name: string;
  phone: string;
  service: string | null;
  /** В landing_leads поле называется product (цель/задача заявки). */
  product: string | null;
  visit_date: string | null;
  source: string;
  /** Появляются после миграции 090: у старых строк полей нет. */
  segment?: string | null;
  segment_source?: string | null;
  agent_interest?: string | null;
  product_id?: string | null;
  page_path?: string | null;
  status: LeadStatus;
  notes: string | null;
  payload?: Record<string, unknown> | null;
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
      const { count, error } = await client.from('landing_leads').select('id', { count: 'exact', head: true });
      if (error) throw new Error(error.message);
      if ((count ?? 0) > 0) return;

      const file = readFileLeads();
      if (!file.length) return;

      const { error: insertError } = await client.from('landing_leads').upsert(
        file.map((lead) => ({
          id: lead.id,
          account_id: lead.accountId,
          client_name: lead.clientName,
          name: lead.name,
          phone: lead.phone,
          service: lead.service,
          product: lead.goal,
          visit_date: lead.visitDate,
          source: lead.source,
          status: lead.status,
          notes: lead.notes,
          payload: lead.payload ?? null,
          segment: normalizeLeadSegment(lead.segment),
          segment_source: normalizeSegmentSource(lead.segmentSource),
          agent_interest: normalizeAgentInterest(lead.agentInterest),
          product_id: lead.productId ?? null,
          page_path: normalizePagePath(lead.pagePath),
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
    return Array.isArray(parsed) ? (parsed as AdminLead[]).map(normalizeFileLead) : [];
  } catch (error) {
    console.warn('[leads] store is not readable:', error instanceof Error ? error.message : error);
    return [];
  }
}

/**
 * Дополнить заявку из файла полями 090.
 *
 * Файловый стор — это JSON, созданный до сегментации. Приводим к тем же
 * умолчаниям, что и строки БД: `unknown` + null, иначе UI показывал бы
 * `undefined` в колонке «Сегмент».
 */
function normalizeFileLead(lead: AdminLead): AdminLead {
  return {
    ...lead,
    segment: normalizeLeadSegment(lead.segment),
    segmentSource: normalizeSegmentSource(lead.segmentSource),
    agentInterest: normalizeAgentInterest(lead.agentInterest),
    productId: typeof lead.productId === 'string' && lead.productId ? lead.productId : null,
    pagePath: normalizePagePath(lead.pagePath),
  };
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
    goal: row.product,
    visitDate: row.visit_date,
    source: row.source,
    segment: normalizeLeadSegment(row.segment),
    segmentSource: normalizeSegmentSource(row.segment_source),
    agentInterest: normalizeAgentInterest(row.agent_interest),
    productId: typeof row.product_id === 'string' && row.product_id ? row.product_id : null,
    pagePath: normalizePagePath(row.page_path),
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    payload: row.payload ?? null,
  };
}

export async function saveLead(input: LeadInput): Promise<AdminLead> {
  const base = {
    account_id: input.accountId ?? null,
    client_name: input.clientName ?? null,
    name: input.name.slice(0, 255),
    phone: input.phone.slice(0, 50),
    service: input.service?.slice(0, 255) || null,
    product: input.goal?.slice(0, 300) || null,
    visit_date: input.visitDate?.slice(0, 40) || null,
    source: input.source || 'widget',
    status: 'new' as LeadStatus,
    turnover: input.turnover ?? null,
    segment: normalizeLeadSegment(input.segment),
    segment_source: normalizeSegmentSource(input.segmentSource),
    agent_interest: normalizeAgentInterest(input.agentInterest),
    product_id: input.productId ?? null,
    page_path: normalizePagePath(input.pagePath),
    payload: input.payload ?? null,
  };

  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');
    const { data, error } = await client.from('landing_leads').insert(base).select('*').single();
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
    goal: base.product,
    visitDate: base.visit_date,
    source: base.source,
    status: 'new',
    notes: null,
    segment: base.segment,
    segmentSource: base.segment_source,
    agentInterest: base.agent_interest,
    productId: base.product_id,
    pagePath: base.page_path,
    createdAt: new Date().toISOString(),
    payload: input.payload ?? null,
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

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /23505|duplicate key|unique constraint/i.test(message);
}

/**
 * Найти заявку по служебному полю payload (reference, idempotency_key).
 *
 * Нужно для повторной отправки формы/канваса: если ключ уже есть, второй лид
 * не создаётся. В Supabase используется jsonb-contains; в файловом сторе —
 * линейный поиск, что нормально для локальной разработки и пилота.
 */
export async function findLeadByPayloadKey(
  key: string,
  value: string,
): Promise<AdminLead | null> {
  if (!/^[A-Za-z0-9_]{1,64}$/.test(key) || !value) return null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('landing_leads')
      .select('*')
      .contains('payload', { [key]: value })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapRow(data as LeadRow) : null;
  }

  return readFileLeads().find((lead) => lead.payload && lead.payload[key] === value) ?? null;
}

/**
 * Идемпотентная запись заявки. Повторный вызов с тем же ключом возвращает уже
 * созданную заявку, а не второй лид. Гонку двух одновременных запросов ловит
 * unique index на `payload->>'idempotency_key'` (миграция 023): проигравший
 * получает duplicate key и дочитывает победителя.
 */
export async function saveLeadIdempotent(
  input: LeadInput,
  idempotencyKey: string,
): Promise<AdminLead> {
  const key = idempotencyKey.trim();
  if (!key) throw new Error('idempotency_key is required');

  const existing = await findLeadByPayloadKey('idempotency_key', key);
  if (existing) return { ...existing, created: false };

  const payload = { ...(input.payload ?? {}), idempotency_key: key };

  try {
    const saved = await saveLead({ ...input, payload });
    return { ...saved, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;

    const raced = await findLeadByPayloadKey('idempotency_key', key);
    if (raced) return { ...raced, created: false };
    throw error;
  }
}

export async function listLeads(limit = 100): Promise<AdminLead[]> {
  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('landing_leads')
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

/** Опции чтения заявок для счётчиков: демо-строки по умолчанию не считаем. */
export interface LeadReadOptions {
  /** true — учитывать демо/тестовые заявки. Метрикам это не нужно. */
  includeDemo?: boolean;
}

/** Новые заявки за последние N часов — для блока «Требует внимания». */
export async function countNewLeads(
  hours = 24,
  accountId?: string | null,
  options: LeadReadOptions = {},
): Promise<number> {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  // Тенант клиентского агента (миграция 041): считаем заявки одного аккаунта.
  const tenant = typeof accountId === 'string' && accountId.trim().length > 0 ? accountId.trim() : null;
  const includeDemo = options.includeDemo === true;

  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) return 0;

    if (!includeDemo) {
      // Демо-строки вычитаем в памяти, а не фильтром PostgREST: нужно
      // одновременно отсечь `source like %demo%` и сохранить настоящий источник
      // `demo` (брони с витрин), а jsonb-условие «payload->>demo <> true» в SQL
      // выкинуло бы все строки с payload = null. Окно — часы/дни, поэтому
      // выбирать строки дешевле, чем ошибиться в цифрах.
      let request = client
        .from('landing_leads')
        .select('source, payload')
        .gte('created_at', since);
      if (tenant) request = request.eq('account_id', tenant);
      const { data, error } = await request.limit(20_000);
      if (error) return 0;
      return ((data || []) as { source: string | null; payload: Record<string, unknown> | null }[])
        .filter((row) => !isDemoLead({ source: row.source ?? '', payload: row.payload }))
        .length;
    }

    let request = client
      .from('landing_leads')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', since);
    if (tenant) request = request.eq('account_id', tenant);
    const { count, error } = await request;
    if (error) return 0;
    return count ?? 0;
  }

  return readFileLeads().filter(
    (lead) =>
      lead.createdAt >= since &&
      (!tenant || lead.accountId === tenant) &&
      (includeDemo || !isDemoLead(lead)),
  ).length;
}
/* -------------------------------------------------------------------------- */
/* Админка: выборка и правка                                                  */
/* -------------------------------------------------------------------------- */

export const LEAD_STATUSES = ['new', 'contacted', 'booked', 'won', 'lost'] as const;
export type LeadStatusValue = (typeof LEAD_STATUSES)[number];

export function isLeadStatus(value: unknown): value is LeadStatusValue {
  return typeof value === 'string' && (LEAD_STATUSES as readonly string[]).includes(value);
}

export interface LeadQuery {
  status?: string;
  accountId?: string;
  /** Сегмент бизнеса (090): smb | mid | enterprise | unknown. */
  segment?: string;
  /** id товара каталога (090): фильтр «все лиды на агента». */
  productId?: string;
  /** За сколько последних дней. 0 или undefined — всё время. */
  days?: number;
  limit?: number;
}

/**
 * Заявки с фильтрами для админского экрана.
 *
 * Отличие от `listLeads`: тот отдаёт «последние N вообще» и используется
 * метриками, а здесь нужен фильтр по статусу и периоду — иначе разбирать
 * десятки заявок глазами в одном списке невозможно.
 *
 * Фильтр по статусу применяется в БД, а не в памяти: заявок со временем станет
 * больше, чем разумно тянуть в процесс.
 */
export async function listLeadsFiltered(query: LeadQuery = {}): Promise<AdminLead[]> {
  const limit = Math.min(Math.max(query.limit ?? 300, 1), 2000);
  const status = isLeadStatus(query.status) ? query.status : null;
  const segment = isLeadSegment(query.segment) ? query.segment : null;
  const productId =
    typeof query.productId === 'string' && UUID_RE.test(query.productId)
      ? query.productId
      : null;
  const since =
    query.days && query.days > 0
      ? new Date(Date.now() - Math.floor(query.days) * 24 * 60 * 60 * 1000).toISOString()
      : null;

  if (await isSupabaseReady()) {
    await seedLeadsFromFileOnce();
    const client = serviceClient();
    if (!client) return [];

    let request = client.from('landing_leads').select('*').order('created_at', { ascending: false }).limit(limit);
    if (status) request = request.eq('status', status);
    if (segment) request = request.eq('segment', segment);
    if (productId) request = request.eq('product_id', productId);
    if (query.accountId) request = request.eq('account_id', query.accountId);
    if (since) request = request.gte('created_at', since);

    const { data, error } = await request;
    if (error) throw new Error(error.message);
    return ((data || []) as LeadRow[]).map(mapRow);
  }

  const sinceMs = since ? Date.parse(since) : null;
  return readFileLeads()
    .filter((lead) => {
      if (status && lead.status !== status) return false;
      if (segment && lead.segment !== segment) return false;
      if (productId && lead.productId !== productId) return false;
      if (query.accountId && lead.accountId !== query.accountId) return false;
      if (sinceMs === null) return true;
      return Date.parse(lead.createdAt) >= sinceMs;
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, limit);
}

export interface LeadPatch {
  status?: string;
  notes?: string;
}

/**
 * Правка заявки из админки: статус и заметка.
 *
 * Статус — единственное, что превращает таблицу заявок в рабочий инструмент:
 * без него нельзя отличить «перезвонили, записали» от «ещё не трогали».
 * Разрешённые значения проверяются здесь же, у роута иное значение отвергается.
 */
export async function updateLead(id: string, patch: LeadPatch): Promise<AdminLead> {
  const update: { status?: LeadStatusValue; notes?: string | null } = {};

  if (patch.status !== undefined) {
    if (!isLeadStatus(patch.status)) throw new LeadError('Неизвестный статус заявки', 400);
    update.status = patch.status;
  }
  if (patch.notes !== undefined) {
    update.notes = patch.notes.trim().slice(0, 2000) || null;
  }
  if (Object.keys(update).length === 0) throw new LeadError('Нечего сохранять', 400);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');

    const { data, error } = await client.from('landing_leads').update(update).eq('id', id).select('*').maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new LeadError('Заявка не найдена', 404);
    return mapRow(data as LeadRow);
  }

  // Файловый стор: та же очередь записи, что у `saveLead`. Читаем под очередью,
  // иначе параллельная заявка перезапишет правку статуса.
  const task = writeQueue.then(() => {
    const leads = readFileLeads();
    const lead = leads.find((item) => item.id === id);
    if (!lead) throw new LeadError('Заявка не найдена', 404);
    if (update.status) lead.status = update.status;
    if (update.notes !== undefined) lead.notes = update.notes;
    writeFileLeads(leads);
    return lead;
  });
  writeQueue = task.catch(() => undefined);
  return task;
}
