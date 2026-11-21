import type { SupabaseClient } from '@supabase/supabase-js';

import { serviceClient } from '@/lib/store/supabase';

import {
  ingestKeyPrefixOf,
  mintAgentOpsIngestKey,
  verifyAgentOpsIngestKey,
} from './keys';
import type {
  AgentOpsActorInput,
  AgentOpsEnvironment,
  AgentOpsEventRow,
  AgentOpsProject,
  AgentOpsProjectKind,
  AgentOpsProjectStatus,
} from './types';
import {
  FREE_ACCOUNT_PLAN,
  betterPlan,
  monthStartIso,
  planBySku,
  type AgentOpsAccountPlan,
} from './plans';

/**
 * Доступ к таблицам AgentOps (миграции 130/131).
 *
 * Правила:
 *   1. Только `service_role`: браузер в Supabase не ходит, RLS deny-all.
 *   2. Ошибки превращаются в `AgentOpsStoreError` с кодом, по которому роут
 *      выбирает статус: `MISSING_TABLE` → 503 «примените миграцию», `CONFLICT`
 *      → 409, остальное → 500. Сырой текст PostgREST наружу не уходит.
 *   3. Каждый запрос ограничен `AbortSignal.timeout`: подвисший PostgREST не
 *      должен задерживать оплаченный ответ нашего API (догфуд).
 *   4. Идентичность проекта в tenant-функциях — всегда `(projectId, accountId)`.
 *      Фильтра по одному `projectId` здесь нет намеренно: забыть аккаунт было
 *      бы IDOR-ом.
 */

const MISSING_TABLE_RE = /does not exist|schema cache|Could not find the table|42P01/i;
const TIMEOUT_MS = 2500;

/** Как часто обновлять `last_used_at` ключа: не на каждый батч. */
const TOUCH_INTERVAL_MS = 60_000;

export type AgentOpsStoreErrorCode =
  | 'MISSING_TABLE'
  | 'READ_FAILED'
  | 'WRITE_FAILED'
  | 'CONFLICT';

export class AgentOpsStoreError extends Error {
  readonly code: AgentOpsStoreErrorCode;

  constructor(message: string, code: AgentOpsStoreErrorCode) {
    super(message);
    this.name = 'AgentOpsStoreError';
    this.code = code;
  }
}

function mapStoreError(
  error: { code?: string | null; message: string },
  fallback: AgentOpsStoreErrorCode,
): AgentOpsStoreError {
  if (error.code === '42P01' || MISSING_TABLE_RE.test(error.message)) {
    return new AgentOpsStoreError(
      'AgentOps хранилище не инициализировано: примените миграцию 130_agentops_foundation.sql',
      'MISSING_TABLE',
    );
  }
  if (error.code === '23505') {
    return new AgentOpsStoreError('Проект с таким slug уже существует', 'CONFLICT');
  }
  return new AgentOpsStoreError(
    fallback === 'READ_FAILED'
      ? 'Не удалось прочитать данные AgentOps'
      : 'Не удалось записать данные AgentOps',
    fallback,
  );
}

function requireClient(code: AgentOpsStoreErrorCode): SupabaseClient {
  const client = serviceClient();
  if (!client) {
    throw new AgentOpsStoreError(
      'AgentOps недоступен: Supabase не настроен (SUPABASE_URL/SUPABASE_SERVICE_KEY)',
      code,
    );
  }
  return client;
}

/* ------------------------------- Проекты ---------------------------------- */

const PROJECT_COLUMNS =
  'id, account_id, slug, name, kind, environment, status, retention_days, ' +
  'sampling_rate, created_at, updated_at';

/**
 * Строка БД → DTO. `null` — запись нечитаема: одна кривая строка не должна
 * ломать список проектов, но и притворяться валидной она не обязана.
 */
export function agentOpsProjectFromRow(row: unknown): AgentOpsProject | null {
  if (!row || typeof row !== 'object') return null;
  const raw = row as Record<string, unknown>;

  if (typeof raw.id !== 'string' || typeof raw.slug !== 'string') return null;
  if (typeof raw.name !== 'string') return null;
  if (raw.kind !== 'first_party' && raw.kind !== 'tenant') return null;

  const environment: AgentOpsEnvironment =
    raw.environment === 'staging' || raw.environment === 'development'
      ? raw.environment
      : 'production';
  const status: AgentOpsProjectStatus =
    raw.status === 'paused' || raw.status === 'archived' ? raw.status : 'active';

  const retention = Number(raw.retention_days);
  const sampling = Number(raw.sampling_rate);

  return {
    id: raw.id,
    accountId: typeof raw.account_id === 'string' ? raw.account_id : null,
    slug: raw.slug,
    name: raw.name,
    kind: raw.kind as AgentOpsProjectKind,
    environment,
    status,
    retentionDays: Number.isFinite(retention) && retention > 0 ? Math.floor(retention) : 30,
    samplingRate: Number.isFinite(sampling) && sampling > 0 ? sampling : 1,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : new Date(0).toISOString(),
    updatedAt: typeof raw.updated_at === 'string' ? raw.updated_at : new Date(0).toISOString(),
  };
}

export interface AgentOpsIngestAuth {
  project: AgentOpsProject;
  keyId: string;
}

/** Уже отправленные `last_used_at`: не писать в БД на каждый батч. */
const touchedKeys = new Map<string, number>();

function touchIngestKey(client: SupabaseClient, keyId: string): void {
  const now = Date.now();
  const last = touchedKeys.get(keyId) ?? 0;
  if (now - last < TOUCH_INTERVAL_MS) return;
  touchedKeys.set(keyId, now);

  // Best-effort: телеметрия ключа не важнее ответа ingest'у.
  client
    .from('agentops_ingest_keys')
    .update({ last_used_at: new Date(now).toISOString() })
    .eq('id', keyId)
    .then(
      () => undefined,
      () => undefined,
    );
}

/**
 * Ключ ingest → проект. `null` — ключ неизвестен, отозван, просрочен по формату
 * или проект не активен. Это единственное место, где ключ проверяется.
 */
export async function projectForAgentOpsIngestKey(
  rawKey: string,
): Promise<AgentOpsIngestAuth | null> {
  const prefix = ingestKeyPrefixOf(rawKey);
  if (!prefix) return null;

  const client = requireClient('READ_FAILED');
  const { data, error } = await client
    .from('agentops_ingest_keys')
    .select(`id, key_hash, revoked_at, project:agentops_projects(${PROJECT_COLUMNS})`)
    .eq('key_prefix', prefix)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();

  if (error) throw mapStoreError(error, 'READ_FAILED');
  if (!data) return null;

  const row = data as unknown as {
    id?: unknown;
    key_hash?: unknown;
    revoked_at?: unknown;
    project?: unknown;
  };

  if (typeof row.id !== 'string' || typeof row.key_hash !== 'string') return null;
  if (row.revoked_at) return null;
  if (!verifyAgentOpsIngestKey(rawKey, row.key_hash)) return null;

  const project = agentOpsProjectFromRow(row.project);
  if (!project || project.status !== 'active') return null;

  touchIngestKey(client, row.id);
  return { project, keyId: row.id };
}

/** Проекты аккаунта: только свои. Чужой `accountId` сюда не попадает. */
export async function listAgentOpsProjects(accountId: string): Promise<AgentOpsProject[]> {
  const client = requireClient('READ_FAILED');
  const { data, error } = await client
    .from('agentops_projects')
    .select(PROJECT_COLUMNS)
    .eq('account_id', accountId)
    .order('created_at', { ascending: true })
    .limit(50)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'READ_FAILED');

  return ((data ?? []) as unknown[])
    .map(agentOpsProjectFromRow)
    .filter((project): project is AgentOpsProject => project !== null);
}

export async function countAgentOpsProjects(accountId: string): Promise<number> {
  const client = requireClient('READ_FAILED');
  const { count, error } = await client
    .from('agentops_projects')
    .select('id', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'READ_FAILED');
  return typeof count === 'number' ? count : 0;
}

/**
 * Проекты студии: `account_id is null`. Это скоуп входа через админку
 * (`mono-main` и собственные проекты, созданные из `/admin`).
 */
export async function listStudioAgentOpsProjects(): Promise<AgentOpsProject[]> {
  const client = requireClient('READ_FAILED');
  const { data, error } = await client
    .from('agentops_projects')
    .select(PROJECT_COLUMNS)
    .is('account_id', null)
    .order('created_at', { ascending: true })
    .limit(50)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'READ_FAILED');

  return ((data ?? []) as unknown[])
    .map(agentOpsProjectFromRow)
    .filter((project): project is AgentOpsProject => project !== null);
}

export async function countStudioAgentOpsProjects(): Promise<number> {
  const client = requireClient('READ_FAILED');
  const { count, error } = await client
    .from('agentops_projects')
    .select('id', { count: 'exact', head: true })
    .is('account_id', null)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'READ_FAILED');
  return typeof count === 'number' ? count : 0;
}

/** Проект студии по id. `null` — нет или он клиентский. */
export async function agentOpsProjectForStudio(
  projectId: string,
): Promise<AgentOpsProject | null> {
  const client = requireClient('READ_FAILED');
  const { data, error } = await client
    .from('agentops_projects')
    .select(PROJECT_COLUMNS)
    .eq('id', projectId)
    .is('account_id', null)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();

  if (error) throw mapStoreError(error, 'READ_FAILED');
  return data ? agentOpsProjectFromRow(data) : null;
}

/**
 * Проект по `(projectId, accountId)`. `null` — не существует ИЛИ чужой.
 * Роут обязан отвечать 404 в обоих случаях: 403 подтвердил бы существование.
 */
export async function agentOpsProjectForAccount(
  projectId: string,
  accountId: string,
): Promise<AgentOpsProject | null> {
  const client = requireClient('READ_FAILED');
  const { data, error } = await client
    .from('agentops_projects')
    .select(PROJECT_COLUMNS)
    .eq('id', projectId)
    .eq('account_id', accountId)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();

  if (error) throw mapStoreError(error, 'READ_FAILED');
  return data ? agentOpsProjectFromRow(data) : null;
}

export interface CreateAgentOpsProjectInput {
  /** `null` — проект студии (`first_party`), иначе проект клиента. */
  accountId: string | null;
  kind: AgentOpsProjectKind;
  name: string;
  slug: string;
  environment: AgentOpsEnvironment;
  /** Срок хранения; по умолчанию 30. Для клиента ограничен тарифом. */
  retentionDays?: number;
}

/**
 * Новый проект. `tenant` требует аккаунт, `first_party` — наоборот; та же
 * пара условий стоит CHECK-ом в миграции 130, здесь она даёт понятную ошибку
 * до INSERT-а, а не 23514 из Postgres.
 */
export async function createAgentOpsProject(
  input: CreateAgentOpsProjectInput,
): Promise<AgentOpsProject> {
  if ((input.kind === 'tenant') !== (input.accountId !== null)) {
    throw new AgentOpsStoreError(
      'Проект: tenant требует аккаунт, first_party — нет',
      'WRITE_FAILED',
    );
  }

  const client = requireClient('WRITE_FAILED');
  const { data, error } = await client
    .from('agentops_projects')
    .insert({
      account_id: input.accountId,
      slug: input.slug,
      name: input.name,
      kind: input.kind,
      environment: input.environment,
      status: 'active',
      retention_days: Math.min(365, Math.max(1, Math.floor(input.retentionDays ?? 30))),
    })
    .select(PROJECT_COLUMNS)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .single();

  if (error) throw mapStoreError(error, 'WRITE_FAILED');

  const project = agentOpsProjectFromRow(data);
  if (!project) {
    throw new AgentOpsStoreError('Проект создан, но ответ БД нечитаем', 'WRITE_FAILED');
  }
  return project;
}

/* -------------------------------- Ключи ----------------------------------- */

export interface AgentOpsIngestKeyRow {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/**
 * Ключи проекта для UI. Секрет и хеш сюда не попадают: в списке только
 * публичный префикс — иначе ключ «утёк бы» через обычный GET.
 */
export async function listAgentOpsIngestKeys(
  projectId: string,
): Promise<AgentOpsIngestKeyRow[]> {
  const client = requireClient('READ_FAILED');
  const { data, error } = await client
    .from('agentops_ingest_keys')
    .select('id, label, key_prefix, created_at, last_used_at, revoked_at')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(50)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'READ_FAILED');

  return ((data ?? []) as unknown as Array<Record<string, unknown>>).flatMap((row) => {
    if (typeof row.id !== 'string' || typeof row.key_prefix !== 'string') return [];
    return [
      {
        id: row.id,
        label: typeof row.label === 'string' ? row.label : '',
        prefix: row.key_prefix,
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
        lastUsedAt: typeof row.last_used_at === 'string' ? row.last_used_at : null,
        revokedAt: typeof row.revoked_at === 'string' ? row.revoked_at : null,
      },
    ];
  });
}

export interface IssuedAgentOpsIngestKey {
  id: string;
  prefix: string;
  /** Секрет. Показывается один раз; в БД хранится только его хеш. */
  value: string;
  label: string;
  createdAt: string;
}

export async function issueAgentOpsIngestKey(
  projectId: string,
  label: string,
): Promise<IssuedAgentOpsIngestKey> {
  const client = requireClient('WRITE_FAILED');
  const minted = mintAgentOpsIngestKey();

  const { data, error } = await client
    .from('agentops_ingest_keys')
    .insert({
      project_id: projectId,
      label: label.slice(0, 80),
      key_prefix: minted.prefix,
      key_hash: minted.hash,
    })
    .select('id, created_at')
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .single();

  if (error) throw mapStoreError(error, 'WRITE_FAILED');

  const row = data as unknown as { id?: unknown; created_at?: unknown };
  if (typeof row.id !== 'string') {
    throw new AgentOpsStoreError('Ключ создан, но ответ БД нечитаем', 'WRITE_FAILED');
  }

  return {
    id: row.id,
    prefix: minted.prefix,
    value: minted.value,
    label: label.slice(0, 80),
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  };
}

/** Отзыв ключа. `false` — ключа нет или он уже отозван (повтор идемпотентен). */
export async function revokeAgentOpsIngestKey(
  projectId: string,
  keyId: string,
): Promise<boolean> {
  const client = requireClient('WRITE_FAILED');
  const { data, error } = await client
    .from('agentops_ingest_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', keyId)
    .eq('project_id', projectId)
    .is('revoked_at', null)
    .select('id')
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'WRITE_FAILED');
  return Array.isArray(data) && data.length > 0;
}

/* ------------------------------- События ---------------------------------- */

/**
 * Запись батча событий. Повтор `(project_id, event_id)` не создаёт строку:
 * `ignoreDuplicates` превращает ретрай SDK в no-op, а не в 500.
 */
export async function insertAgentOpsEvents(
  rows: readonly AgentOpsEventRow[],
): Promise<{ inserted: number }> {
  if (rows.length === 0) return { inserted: 0 };

  const client = requireClient('WRITE_FAILED');
  const { data, error } = await client
    .from('agentops_events')
    .upsert(rows as unknown as Record<string, unknown>[], {
      onConflict: 'project_id,event_id',
      ignoreDuplicates: true,
    })
    .select('id')
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'WRITE_FAILED');
  return { inserted: Array.isArray(data) ? data.length : 0 };
}

/**
 * Создать недостающих акторов и вернуть карту `identity_key → id`.
 *
 * Существующие строки не перезаписываются: `first_seen_at` и `trust_tier`
 * не должны «съезжать» от нового события с более слабым claim'ом. Обновляется
 * только `last_seen_at` — одним запросом на батч.
 */
export async function upsertAgentOpsActors(
  actors: readonly AgentOpsActorInput[],
): Promise<Record<string, string>> {
  if (actors.length === 0) return {};

  const newest: Record<string, AgentOpsActorInput> = {};
  for (let index = 0; index < actors.length; index += 1) {
    const actor = actors[index];
    const current = newest[actor.identity_key];
    if (!current || current.last_seen_at < actor.last_seen_at) {
      newest[actor.identity_key] = actor;
    }
  }

  const keys = Object.keys(newest);
  if (keys.length === 0) return {};

  const client = requireClient('WRITE_FAILED');
  const projectId = newest[keys[0]].project_id;

  const { error } = await client
    .from('agentops_agent_actors')
    .upsert(
      keys.map((key) => newest[key] as unknown as Record<string, unknown>),
      { onConflict: 'project_id,identity_key', ignoreDuplicates: true },
    )
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) throw mapStoreError(error, 'WRITE_FAILED');

  const { data, error: readError } = await client
    .from('agentops_agent_actors')
    .select('id, identity_key')
    .eq('project_id', projectId)
    .in('identity_key', keys)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (readError) throw mapStoreError(readError, 'READ_FAILED');

  const ids: Record<string, string> = {};
  ((data ?? []) as unknown[]).forEach((row) => {
    if (!row || typeof row !== 'object') return;
    const value = row as { id?: unknown; identity_key?: unknown };
    if (typeof value.id === 'string' && typeof value.identity_key === 'string') {
      ids[value.identity_key] = value.id;
    }
  });

  let latest = newest[keys[0]].last_seen_at;
  for (let index = 1; index < keys.length; index += 1) {
    const value = newest[keys[index]].last_seen_at;
    if (value > latest) latest = value;
  }

  client
    .from('agentops_agent_actors')
    .update({ last_seen_at: latest })
    .eq('project_id', projectId)
    .in('identity_key', keys)
    .then(
      () => undefined,
      () => undefined,
    );

  return ids;
}

/* ----------------------------- Тариф и квота ------------------------------ */

/**
 * Действующий тариф аккаунта. Нет entitlement (или он истёк) — Free.
 * Сбой чтения не даёт 500: безопаснее применить free-лимиты, чем открыть
 * тенанта без ограничений.
 */
export async function agentOpsPlanForAccount(accountId: string): Promise<AgentOpsAccountPlan> {
  const client = serviceClient();
  if (!client) return FREE_ACCOUNT_PLAN;

  const { data, error } = await client
    .from('entitlements')
    .select('sku_id, expires_at')
    .eq('account_id', accountId)
    .eq('status', 'active')
    .like('sku_id', 'agentops-%')
    .limit(20)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) {
    if (!MISSING_TABLE_RE.test(error.message)) {
      console.warn('[agentops/store] plan read failed:', error.message);
    }
    return FREE_ACCOUNT_PLAN;
  }

  const now = Date.now();
  let best = FREE_ACCOUNT_PLAN;

  ((data ?? []) as unknown as Array<{ sku_id?: unknown; expires_at?: unknown }>).forEach((row) => {
    const sku = typeof row.sku_id === 'string' ? row.sku_id : null;
    const plan = planBySku(sku);
    if (!plan) return;

    const expiresAt = typeof row.expires_at === 'string' ? row.expires_at : null;
    const expiresMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
    if (Number.isFinite(expiresMs) && expiresMs <= now) return;

    best = betterPlan(best, {
      plan,
      sku,
      source: 'entitlement',
      expiresAt,
    });
  });

  return best;
}

/** Сколько событий проект принял с начала календарного месяца (UTC). */
export async function monthlyEventUsage(
  projectId: string,
  now: Date = new Date(),
): Promise<number> {
  const client = serviceClient();
  if (!client) return 0;

  const { count, error } = await client
    .from('agentops_events')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .gte('occurred_at', monthStartIso(now))
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

  if (error) {
    if (!MISSING_TABLE_RE.test(error.message)) {
      console.warn('[agentops/store] usage read failed:', error.message);
    }
    return 0;
  }

  return typeof count === 'number' ? count : 0;
}
