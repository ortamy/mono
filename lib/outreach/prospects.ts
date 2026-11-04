import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { oneLine } from '@/lib/ai-guard';
import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import {
  DEFAULT_CITY,
  isProspectLocale,
  isProspectStatus,
  MAX_PROSPECT_DEDUPE_KEY,
  prospectInputSchema,
  type ImportProspectsResult,
  type OutreachProspect,
  type ProspectInput,
  type ProspectLocale,
  type ProspectStatus,
} from './types';

/**
 * Стор проспектов (миграция 044).
 *
 * Два режима, как у остальных сторов проекта:
 *   • Supabase (`outreach_prospects`) — прод и обычный запуск CLI;
 *   • JSON в `data/` — локальная разработка, тесты и preview-режим без базы.
 *
 * Ключ дедупликации считается здесь, а не в базе: он должен быть одинаковым и
 * для Supabase, и для файлового режима, и для повторного импорта того же CSV.
 * Приоритет полей: домен → телефон → имя|город. Домен надёжнее всего (клиника
 * может сменить телефон, но не сайт), имя — последний резерв.
 *
 * Все внешние строки проходят через `oneLine`: перевод строки в названии
 * компании сломал бы и заголовок Telegram-сообщения, и структуру промпта.
 */

const DATA_DIR = process.env.MONO_OUTREACH_STORE_DIR || process.env.MONO_AGENTS_STORE_DIR || join(process.cwd(), 'data');
const PROSPECTS_FILE = join(DATA_DIR, 'outreach-prospects.json');

/** Потолок файлового режима: старые проспекты не нужны, а файл не должен расти. */
const MAX_PROSPECTS = 5000;
const DEFAULT_READ_LIMIT = 50;

interface ProspectRow {
  id: string;
  campaign: string;
  company_name: string;
  city: string;
  category: string;
  website: string;
  email: string;
  phone: string;
  instagram: string;
  locale: string;
  site_title: string;
  site_description: string;
  notes: string;
  status: string;
  dedupe_key: string;
  created_at: string;
  enriched_at: string | null;
}

/* -------------------------------------------------------------------------- */
/* Нормализация                                                               */
/* -------------------------------------------------------------------------- */

/** Полный URL с схемой и без хвостового слэша; пустая строка — сайта нет. */
export function normalizeWebsite(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || !host.includes('.')) return '';
    const path = url.pathname.replace(/\/+$/, '');
    return `${url.protocol}//${host}${path}`;
  } catch {
    return '';
  }
}

export function websiteHost(website: string): string {
  try {
    return new URL(website).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Только цифры; `00` в начале — международный префикс, его убираем. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.replace(/^00/, '');
}

/** Instagram-хэндл без `@` и без ссылки. */
export function normalizeInstagram(raw: string): string {
  const value = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '');
  return value.replace(/^@/, '').replace(/\/.*$/, '').trim();
}

/**
 * Ключ дедупликации. Домен — самый стабильный признак, телефон — второй,
 * имя+город — последний резерв (у клиники может не быть ни сайта, ни номера).
 */
export function prospectDedupeKey(
  input: Pick<ProspectInput, 'companyName' | 'city' | 'website' | 'phone'>,
): string {
  const host = websiteHost(normalizeWebsite(input.website ?? ''));
  if (host) return `web:${host}`.slice(0, MAX_PROSPECT_DEDUPE_KEY);

  const phone = normalizePhone(input.phone ?? '');
  if (phone.length >= 7) return `tel:${phone}`.slice(0, MAX_PROSPECT_DEDUPE_KEY);

  const name = (input.companyName ?? '')
    .toLowerCase()
    .replace(/[^0-9a-z\u00C0-\u024F\u0400-\u04FF\u10A0-\u10FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const city = (input.city || DEFAULT_CITY).toLowerCase().trim();
  return `name:${name}|${city}`.slice(0, MAX_PROSPECT_DEDUPE_KEY);
}

/** Разобрать и нормализовать вход; бросает zod-ошибку с понятным текстом. */
export function normalizeProspectInput(raw: ProspectInput): ProspectInput {
  const parsed = prospectInputSchema.parse(raw);
  return {
    campaign: oneLine(parsed.campaign, 80) || 'mvp',
    companyName: oneLine(parsed.companyName, 200),
    city: oneLine(parsed.city, 80) || DEFAULT_CITY,
    category: oneLine(parsed.category, 60) || 'dental',
    website: normalizeWebsite(parsed.website),
    email: oneLine(parsed.email, 254).toLowerCase(),
    phone: oneLine(parsed.phone, 60),
    instagram: normalizeInstagram(oneLine(parsed.instagram, 120)),
    locale: parsed.locale,
    notes: oneLine(parsed.notes, 1000),
  };
}

/* -------------------------------------------------------------------------- */
/* Маппинг                                                                    */
/* -------------------------------------------------------------------------- */

function rowToProspect(row: ProspectRow): OutreachProspect {
  return {
    id: row.id,
    campaign: row.campaign,
    companyName: row.company_name,
    city: row.city,
    category: row.category,
    website: row.website,
    email: row.email,
    phone: row.phone,
    instagram: row.instagram,
    locale: isProspectLocale(row.locale) ? row.locale : 'ru',
    siteTitle: row.site_title,
    siteDescription: row.site_description,
    notes: row.notes,
    status: isProspectStatus(row.status) ? row.status : 'new',
    dedupeKey: row.dedupe_key,
    createdAt: row.created_at,
    enrichedAt: row.enriched_at,
  };
}

function isFileProspect(value: unknown): value is OutreachProspect {
  if (!value || typeof value !== 'object') return false;
  const prospect = value as Partial<OutreachProspect>;
  return (
    typeof prospect.id === 'string' &&
    typeof prospect.companyName === 'string' &&
    typeof prospect.dedupeKey === 'string' &&
    typeof prospect.createdAt === 'string' &&
    isProspectStatus(prospect.status)
  );
}

function inputToRow(input: ProspectInput, createdAt: string): ProspectRow {
  return {
    id: randomUUID(),
    campaign: input.campaign ?? 'mvp',
    company_name: input.companyName,
    city: input.city ?? DEFAULT_CITY,
    category: input.category ?? 'dental',
    website: input.website ?? '',
    email: input.email ?? '',
    phone: input.phone ?? '',
    instagram: input.instagram ?? '',
    locale: input.locale ?? 'ru',
    site_title: '',
    site_description: '',
    notes: input.notes ?? '',
    status: 'new',
    dedupe_key: prospectDedupeKey(input),
    created_at: createdAt,
    enriched_at: null,
  };
}

/**
 * Payload upsert-а: только контактные поля плюс ключ. Жизненный цикл и факты
 * сайта остаются за бортом — см. комментарий у `upsertProspects`.
 */
interface UpsertProspectRow {
  campaign: string;
  company_name: string;
  city: string;
  category: string;
  website: string;
  email: string;
  phone: string;
  instagram: string;
  locale: string;
  notes: string;
  dedupe_key: string;
}

function inputToUpsertRow(input: ProspectInput): UpsertProspectRow {
  return {
    campaign: input.campaign ?? 'mvp',
    company_name: input.companyName,
    city: input.city ?? DEFAULT_CITY,
    category: input.category ?? 'dental',
    website: input.website ?? '',
    email: input.email ?? '',
    phone: input.phone ?? '',
    instagram: input.instagram ?? '',
    locale: input.locale ?? 'ru',
    notes: input.notes ?? '',
    dedupe_key: prospectDedupeKey(input),
  };
}

function rowToFileProspect(row: ProspectRow): OutreachProspect {
  return rowToProspect(row);
}

/* -------------------------------------------------------------------------- */
/* Файловый слой                                                              */
/* -------------------------------------------------------------------------- */

function readFileProspects(): OutreachProspect[] {
  if (!existsSync(PROSPECTS_FILE)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(PROSPECTS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.filter(isFileProspect) : [];
  } catch {
    return [];
  }
}

function writeFileProspects(prospects: OutreachProspect[]): void {
  mkdirSync(dirname(PROSPECTS_FILE), { recursive: true });
  const temp = `${PROSPECTS_FILE}.tmp`;
  writeFileSync(temp, `${JSON.stringify(prospects.slice(0, MAX_PROSPECTS), null, 2)}\n`, 'utf8');
  renameSync(temp, PROSPECTS_FILE);
}

/* -------------------------------------------------------------------------- */
/* Чтение                                                                    */
/* -------------------------------------------------------------------------- */

export interface ListProspectsOptions {
  status?: ProspectStatus;
  /**
   * Несколько статусов сразу — для follow-up: первый шаг уже отправлен, поэтому
   * проспект `drafted`, а не `new`. Пустой массив означает «ничего не читать», а
   * не «любой статус»: иначе случайная ошибка вызывающей стороны вернула бы всю
   * базу и пакет написал бы повторно всем.
   */
  statuses?: ProspectStatus[];
  campaign?: string;
  limit?: number;
  /**
   * Точечная выборка по id — запуск Hunter только для отмеченных в
   * «Лид-менеджере» строк. Пустой массив означает «ничего не читать»: иначе
   * опечатка в вызывающей стороне вернула бы всю базу.
   */
  ids?: string[];
}

/** Проспекты в порядке импорта (старые сверху): пакет черновиков идёт с начала. */
export async function listProspects(options: ListProspectsOptions = {}): Promise<OutreachProspect[]> {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_READ_LIMIT, 1), 500);
  const statuses = options.statuses ?? (options.status ? [options.status] : undefined);
  if (statuses && statuses.length === 0) return [];
  if (options.ids && options.ids.length === 0) return [];
  const ids = options.ids ? Array.from(new Set(options.ids)) : undefined;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('outreach_prospects')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(limit);
    if (statuses) query = query.in('status', statuses);
    if (options.campaign) query = query.eq('campaign', options.campaign);
    if (ids) query = query.in('id', ids);
    const { data, error } = await query;
    if (error) throw new Error(`outreach prospects read failed: ${error.message}`);
    return ((data || []) as ProspectRow[]).map(rowToProspect);
  }

  const selected = ids ? new Set(ids) : null;
  return readFileProspects()
    .filter((prospect) => !statuses || statuses.includes(prospect.status))
    .filter((prospect) => !options.campaign || prospect.campaign === options.campaign)
    .filter((prospect) => !selected || selected.has(prospect.id))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .slice(0, limit);
}

export async function getProspect(id: string): Promise<OutreachProspect | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('outreach_prospects')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`outreach prospect read failed: ${error.message}`);
    return data ? rowToProspect(data as ProspectRow) : null;
  }

  return readFileProspects().find((prospect) => prospect.id === id) ?? null;
}

/** Сколько проспектов в каждом статусе — для отчёта CLI. */
export async function countProspectsByStatus(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return counts;
    const { data, error } = await client.from('outreach_prospects').select('status');
    if (error) throw new Error(`outreach prospects count failed: ${error.message}`);
    for (const row of (data || []) as { status: string }[]) {
      counts[row.status] = (counts[row.status] ?? 0) + 1;
    }
    return counts;
  }

  for (const prospect of readFileProspects()) {
    counts[prospect.status] = (counts[prospect.status] ?? 0) + 1;
  }
  return counts;
}

/* -------------------------------------------------------------------------- */
/* Запись                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Массовый импорт. Возвращает честные счётчики: сколько вставили, сколько
 * отбросили как дубли. Валидные строки не «теряются» молча — ошибки zod
 * собирает вызывающая сторона по номерам строк.
 */
export async function createProspects(inputs: ProspectInput[]): Promise<ImportProspectsResult> {
  const prepared: { input: ProspectInput; row: ProspectRow }[] = [];
  const seen = new Set<string>();
  const createdAt = new Date().toISOString();

  for (const raw of inputs) {
    const input = normalizeProspectInput(raw);
    if (!input.companyName) continue;
    const key = prospectDedupeKey(input);
    if (seen.has(key)) continue;
    seen.add(key);
    prepared.push({ input, row: inputToRow(input, createdAt) });
  }

  if (prepared.length === 0) return { inserted: 0, skipped: inputs.length, total: 0 };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');

    const keys = prepared.map((item) => item.row.dedupe_key);
    const { data: existing, error: lookupError } = await client
      .from('outreach_prospects')
      .select('dedupe_key')
      .in('dedupe_key', keys);
    if (lookupError) {
      throw new Error(
        `outreach prospects lookup failed: ${lookupError.message}. Примените supabase/migrations/044_outreach_mvp.sql`,
      );
    }

    const existingKeys = new Set(((existing || []) as { dedupe_key: string }[]).map((row) => row.dedupe_key));
    const fresh = prepared.filter((item) => !existingKeys.has(item.row.dedupe_key));
    if (fresh.length > 0) {
      // upsert, а не insert: между предварительной проверкой и вставкой мог
      // пройти параллельный импорт. Дубликат по ключу просто игнорируется.
      const { error } = await client
        .from('outreach_prospects')
        .upsert(fresh.map((item) => item.row), { onConflict: 'dedupe_key', ignoreDuplicates: true });
      if (error) throw new Error(`outreach prospects insert failed: ${error.message}`);
    }

    return {
      inserted: fresh.length,
      skipped: inputs.length - fresh.length,
      total: inputs.length,
    };
  }

  const existing = readFileProspects();
  const existingKeys = new Set(existing.map((prospect) => prospect.dedupeKey));
  const fresh = prepared.filter((item) => !existingKeys.has(item.row.dedupe_key));
  if (fresh.length > 0) {
    writeFileProspects([...fresh.map((item) => rowToFileProspect(item.row)), ...existing]);
  }

  return {
    inserted: fresh.length,
    skipped: inputs.length - fresh.length,
    total: inputs.length,
  };
}

export interface UpsertProspectsResult {
  /** Сколько строк реально вставлено. */
  inserted: number;
  /** Сколько существующих строк обновлено контактными полями. */
  updated: number;
  /** Дубли внутри файла/пустые названия — не ошибка, но и не запись. */
  skipped: number;
  /** Сколько строк пришло на вход. */
  total: number;
}

/**
 * Импорт «как в Лид-менеджере»: true upsert по `dedupe_key`.
 *
 * Отличие от `createProspects` (CLI-семантика): совпадение по ключу не
 * отбрасывается, а обновляет контактные поля. Жизненный цикл при этом
 * неприкосновенен — `status`, `created_at`, `enriched_at`, `id` не входят в
 * payload, поэтому повторный импорт не воскрешает `suppressed` и не сдвигает
 * дату добавления. `site_title`/`site_description` тоже не трогаем: это факты
 * обогащения, а не данные файла.
 *
 * PostgREST `upsert` без этих колонок на INSERT получает их DEFAULT, а на
 * ON CONFLICT обновляет только присланные поля — ровно нужная семантика.
 */
export async function upsertProspects(inputs: ProspectInput[]): Promise<UpsertProspectsResult> {
  const prepared: { row: ProspectRow; upsert: UpsertProspectRow }[] = [];
  const seen = new Set<string>();
  const createdAt = new Date().toISOString();

  for (const raw of inputs) {
    const input = normalizeProspectInput(raw);
    if (!input.companyName) continue;
    const key = prospectDedupeKey(input);
    if (seen.has(key)) continue;
    seen.add(key);
    prepared.push({ row: inputToRow(input, createdAt), upsert: inputToUpsertRow(input) });
  }

  const total = inputs.length;
  if (prepared.length === 0) return { inserted: 0, updated: 0, skipped: total, total };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');

    const keys = prepared.map((item) => item.row.dedupe_key);
    const { data: existing, error: lookupError } = await client
      .from('outreach_prospects')
      .select('dedupe_key')
      .in('dedupe_key', keys);
    if (lookupError) {
      throw new Error(
        `outreach prospects lookup failed: ${lookupError.message}. Примените supabase/migrations/044_outreach_mvp.sql`,
      );
    }

    const existingKeys = new Set(
      ((existing || []) as { dedupe_key: string }[]).map((row) => row.dedupe_key),
    );
    const updated = prepared.filter((item) => existingKeys.has(item.row.dedupe_key)).length;

    const { error } = await client
      .from('outreach_prospects')
      .upsert(
        prepared.map((item) => item.upsert),
        { onConflict: 'dedupe_key' },
      );
    if (error) throw new Error(`outreach prospects upsert failed: ${error.message}`);

    return {
      inserted: prepared.length - updated,
      updated,
      skipped: total - prepared.length,
      total,
    };
  }

  const current = readFileProspects();
  const byKey = new Map(current.map((prospect) => [prospect.dedupeKey, prospect]));
  let inserted = 0;
  let updated = 0;

  for (const item of prepared) {
    const key = item.row.dedupe_key;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, rowToFileProspect(item.row));
      inserted += 1;
      continue;
    }

    byKey.set(key, {
      ...existing,
      campaign: item.upsert.campaign,
      companyName: item.upsert.company_name,
      city: item.upsert.city,
      category: item.upsert.category,
      website: item.upsert.website,
      email: item.upsert.email,
      phone: item.upsert.phone,
      instagram: item.upsert.instagram,
      locale: item.upsert.locale as ProspectLocale,
      notes: item.upsert.notes,
    });
    updated += 1;
  }

  writeFileProspects(Array.from(byKey.values()));
  return { inserted, updated, skipped: total - prepared.length, total };
}

/**
 * Поля, которые оператор правит в «Лид-менеджере». `dedupe_key` не входит:
 * ключ — идентичность строки, и пересчёт при правке телефона/сайта мог бы
 * столкнуться с уникальным индексом и молча потерять историю проспекта.
 */
export interface ProspectPatch {
  campaign?: string;
  companyName?: string;
  city?: string;
  category?: string;
  website?: string;
  email?: string;
  phone?: string;
  instagram?: string;
  locale?: ProspectLocale;
  notes?: string;
  status?: ProspectStatus;
}

/** Ручная правка строки. `null` — строки нет. */
export async function updateProspect(
  id: string,
  patch: ProspectPatch,
): Promise<OutreachProspect | null> {
  const current = await getProspect(id);
  if (!current) return null;

  const merged = normalizeProspectInput({
    campaign: patch.campaign ?? current.campaign,
    companyName: patch.companyName ?? current.companyName,
    city: patch.city ?? current.city,
    category: patch.category ?? current.category,
    website: patch.website ?? current.website,
    email: patch.email ?? current.email,
    phone: patch.phone ?? current.phone,
    instagram: patch.instagram ?? current.instagram,
    locale: patch.locale ?? current.locale,
    notes: patch.notes ?? current.notes,
  });
  const status = patch.status ?? current.status;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('outreach_prospects')
      .update({
        campaign: merged.campaign,
        company_name: merged.companyName,
        city: merged.city,
        category: merged.category,
        website: merged.website,
        email: merged.email,
        phone: merged.phone,
        instagram: merged.instagram,
        locale: merged.locale,
        notes: merged.notes,
        status,
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`outreach prospect update failed: ${error.message}`);
    return data ? rowToProspect(data as ProspectRow) : null;
  }

  const prospects = readFileProspects();
  const index = prospects.findIndex((prospect) => prospect.id === id);
  if (index === -1) return null;

  const next: OutreachProspect = {
    ...current,
    campaign: merged.campaign ?? current.campaign,
    companyName: merged.companyName || current.companyName,
    city: merged.city ?? current.city,
    category: merged.category ?? current.category,
    website: merged.website ?? current.website,
    email: merged.email ?? current.email,
    phone: merged.phone ?? current.phone,
    instagram: merged.instagram ?? current.instagram,
    locale: merged.locale ?? current.locale,
    notes: merged.notes ?? current.notes,
    status,
  };
  prospects[index] = next;
  writeFileProspects(prospects);
  return next;
}

/**
 * Удалить проспекта. Черновики в `action_queue` уходят каскадом
 * (`prospect_id references … on delete cascade`, миграция 044) — это часть
 * контракта подтверждения в UI.
 */
export async function deleteProspect(id: string): Promise<boolean> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('outreach_prospects')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) throw new Error(`outreach prospect delete failed: ${error.message}`);
    return ((data || []) as { id: string }[]).length > 0;
  }

  const prospects = readFileProspects();
  const next = prospects.filter((prospect) => prospect.id !== id);
  if (next.length === prospects.length) return false;
  writeFileProspects(next);
  return true;
}

export async function updateProspectStatus(id: string, status: ProspectStatus): Promise<OutreachProspect | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('outreach_prospects')
      .update({ status })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`outreach prospect update failed: ${error.message}`);
    return data ? rowToProspect(data as ProspectRow) : null;
  }

  const prospects = readFileProspects();
  const index = prospects.findIndex((prospect) => prospect.id === id);
  if (index === -1) return null;
  const next: OutreachProspect = { ...prospects[index], status };
  prospects[index] = next;
  writeFileProspects(prospects);
  return next;
}

/**
 * Вернуть проспекта в очередь после отклонения черновика.
 *
 * `draftBatch` ставит `drafted` при создании черновика. Без отката отклонённый
 * черновик оставлял бы проспекта в `drafted` навсегда: следующий запуск ищет
 * только `new`, и повторная попытка была бы невозможна. Меняем статус только
 * из `drafted`, чтобы не перетереть `replied`/`suppressed`, выставленные вручную.
 */
export async function reopenProspect(id: string): Promise<OutreachProspect | null> {
  const current = await getProspect(id);
  if (!current) return null;
  if (current.status !== 'drafted') return current;
  return updateProspectStatus(id, 'new');
}

/** Сохранить факты с сайта (enrich). Ошибка записи не должна ронять пакет. */
export async function updateProspectFacts(
  id: string,
  facts: { title: string; description: string; email?: string },
): Promise<void> {
  const enrichedAt = new Date().toISOString();
  const email = (facts.email ?? '').trim();
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return;

    const patch: {
      site_title: string;
      site_description: string;
      enriched_at: string;
      email?: string;
    } = {
      site_title: facts.title,
      site_description: facts.description,
      enriched_at: enrichedAt,
    };

    if (email) {
      // Дозаполняем только пустую колонку: адрес, введённый оператором вручную,
      // скрапер не должен перетирать своим.
      const { data: current, error: readError } = await client
        .from('outreach_prospects')
        .select('email')
        .eq('id', id)
        .maybeSingle();
      if (readError) throw new Error(`outreach prospect email read failed: ${readError.message}`);
      if (!String(current?.email ?? '').trim()) patch.email = email;
    }

    const { error } = await client.from('outreach_prospects').update(patch).eq('id', id);
    if (error) throw new Error(`outreach prospect facts update failed: ${error.message}`);
    return;
  }

  const prospects = readFileProspects();
  const index = prospects.findIndex((prospect) => prospect.id === id);
  if (index === -1) return;
  const current = prospects[index];
  const nextEmail = email && !current.email.trim() ? email : current.email;
  prospects[index] = {
    ...current,
    siteTitle: facts.title,
    siteDescription: facts.description,
    email: nextEmail,
    enrichedAt,
  };
  writeFileProspects(prospects);
}

/* -------------------------------------------------------------------------- */
/* Обогащение контактами (краулер)                                            */
/* -------------------------------------------------------------------------- */

/** Что краулер узнал о проспекте. Пустые поля означают «не нашёл», а не «стереть». */
export interface ProspectContactPatch {
  phone?: string;
  website?: string;
  email?: string;
  instagram?: string;
}

export interface ProspectEnrichResult {
  /** Строка реально изменилась. */
  updated: boolean;
  /** Проспект вернулся из `skipped` в `new` — Hunter снова его возьмёт. */
  revived: boolean;
}

/**
 * Дозаполнить контакты уже существующего проспекта.
 *
 * Зачем отдельно от `updateProspectFacts`. Тот пишет только факты с сайта
 * (title/description/email) и не трогает телефон с сайтом. Краулер карт приносит
 * ровно недостающее: телефон и адрес сайта, — и это единственный способ
 * реанимировать 42 из 50 строк, которые Hunter уже пометил `skipped`.
 *
 * Три правила, каждое следствие инцидента, а не вкуса:
 *   • пустое поле не перетирает заполненное — значение оператора важнее;
 *   • `dedupe_key` не пересчитываем: он идентичность строки при импорте, а его
 *     смена может столкнуться с уникальным индексом другой строки;
 *   • `skipped` → `new` только если канал связи реально появился. Hunter
 *     пропускает проспекты без телефона/Instagram/email, и без этого отката
 *     дозаполненная строка осталась бы мёртвой навсегда.
 */
export async function enrichProspectContacts(
  id: string,
  patch: ProspectContactPatch,
): Promise<ProspectEnrichResult> {
  const current = await getProspect(id);
  if (!current) return { updated: false, revived: false };

  const phone = current.phone.trim() || normalizePhone(patch.phone ?? '');
  const website = current.website.trim() || normalizeWebsite(patch.website ?? '');
  const email = current.email.trim() || oneLine(patch.email ?? '', 254).toLowerCase();
  const instagram = current.instagram.trim() || normalizeInstagram(oneLine(patch.instagram ?? '', 120));

  const changed =
    phone !== current.phone ||
    website !== current.website ||
    email !== current.email ||
    instagram !== current.instagram;

  if (!changed) return { updated: false, revived: false };

  const hasContact = Boolean(phone || instagram || email);
  const revived = current.status === 'skipped' && hasContact;
  const status: ProspectStatus = revived ? 'new' : current.status;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');

    const { error } = await client
      .from('outreach_prospects')
      .update({ phone, website, email, instagram, status })
      .eq('id', id);
    if (error) throw new Error(`outreach prospect enrich failed: ${error.message}`);
    return { updated: true, revived };
  }

  const prospects = readFileProspects();
  const index = prospects.findIndex((prospect) => prospect.id === id);
  if (index === -1) return { updated: false, revived: false };

  prospects[index] = { ...prospects[index], phone, website, email, instagram, status };
  writeFileProspects(prospects);
  return { updated: true, revived };
}
