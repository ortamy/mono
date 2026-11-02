import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import {
  MAX_COMPETITORS,
  type ClientCompetitor,
  type ClientIntelligenceArtifacts,
  type ClientVisualAudit,
} from './types';

export {
  MAX_COMPETITORS,
  type ClientCompetitor,
  type ClientIntelligenceArtifacts,
  type ClientVisualAudit,
} from './types';

/**
 * Клиентские артефакты уровня интеллекта.
 *
 * Два артефакта Phase B:
 *   • визуальный аудит — отчёт о том, что видно на сайте клиента (наблюдения
 *     vision-модели и сигналы, а не скриншоты: скриншоты остаются внутренними);
 *   • конкурентные заметки — до шести записей, которые оператор вносит вручную.
 *
 * Всё лежит в `account_intelligence` (миграция 071) с `account_id` первичным
 * ключом. Отдельная таблица, а не поля `accounts`: отчёт читают только кабинет
 * и админка, а не каждый запрос аккаунта и не виджет.
 *
 * Модуль не знает про уровни: гейт стоит в роутах, чтобы правило доступа было
 * в одном месте, а хранилище можно было тестировать без аккаунта.
 */

const MAX_FINDINGS = 8;
const MAX_SIGNALS = 8;
const MAX_NAME = 80;
const MAX_FINDING = 320;
const MAX_URL = 500;

const EMPTY: ClientIntelligenceArtifacts = {
  visualAudit: null,
  competitors: [],
  updatedAt: null,
  available: true,
};

const STORE_PATH =
  process.env.MONO_ACCOUNT_INTELLIGENCE_FILE ||
  join(process.cwd(), 'data', 'account-intelligence.json');

interface StoredRow {
  accountId: string;
  visualAudit: ClientVisualAudit | null;
  competitors: ClientCompetitor[];
  updatedAt: string;
}

interface StoreShape {
  rows: StoredRow[];
}

let writeQueue: Promise<unknown> = Promise.resolve();

function readFileStore(): StoreShape {
  if (!existsSync(STORE_PATH)) return { rows: [] };
  try {
    const parsed = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as Partial<StoreShape>;
    return { rows: Array.isArray(parsed.rows) ? (parsed.rows as StoredRow[]) : [] };
  } catch (error) {
    console.error(
      '[intelligence/artifacts] store is not readable, starting empty:',
      error instanceof Error ? error.message : error,
    );
    return { rows: [] };
  }
}

function writeFileStore(store: StoreShape): void {
  mkdirSync(dirname(STORE_PATH), { recursive: true });
  const temp = `${STORE_PATH}.tmp`;
  writeFileSync(temp, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  renameSync(temp, STORE_PATH);
}

function mutateFileStore<T>(fn: (store: StoreShape) => T): Promise<T> {
  const next = writeQueue.then(() => {
    const store = readFileStore();
    const result = fn(store);
    writeFileStore(store);
    return result;
  });
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function oneLine(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function safeUrl(value: unknown): string {
  const raw = oneLine(value, MAX_URL);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

/** Отчёт аудита из БД/JSON → безопасная форма. Мусор отбрасывается, не падает. */
export function normalizeVisualAudit(value: unknown): ClientVisualAudit | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const findings = Array.isArray(input.findings)
    ? input.findings
        .map((item) => oneLine(item, 300))
        .filter(Boolean)
        .slice(0, MAX_FINDINGS)
    : [];
  const signals = Array.isArray(input.signals)
    ? input.signals
        .map((item) => oneLine(item, 200))
        .filter(Boolean)
        .slice(0, MAX_SIGNALS)
    : [];
  const capturedAtRaw = oneLine(input.capturedAt, 40);
  const capturedAt = Number.isNaN(Date.parse(capturedAtRaw))
    ? new Date().toISOString()
    : new Date(capturedAtRaw).toISOString();

  return {
    capturedAt,
    sourceUrl: safeUrl(input.sourceUrl),
    findings,
    signals,
    error: oneLine(input.error, 300) || null,
  };
}

/** Конкурентные заметки → до шести валидных записей. */
export function normalizeCompetitors(value: unknown): ClientCompetitor[] {
  if (!Array.isArray(value)) return [];
  const result: ClientCompetitor[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const input = item as Record<string, unknown>;
    const name = oneLine(input.name, MAX_NAME);
    const finding = oneLine(input.finding, MAX_FINDING);
    if (!name || !finding) continue;
    const website = safeUrl(input.website);
    result.push({ name, website, finding });
    if (result.length >= MAX_COMPETITORS) break;
  }
  return result;
}

function normalizeArtifacts(
  visualAudit: unknown,
  competitors: unknown,
  updatedAt: unknown,
): ClientIntelligenceArtifacts {
  return {
    visualAudit: normalizeVisualAudit(visualAudit),
    competitors: normalizeCompetitors(competitors),
    updatedAt: typeof updatedAt === 'string' ? updatedAt : null,
    available: true,
  };
}

const MISSING_TABLE = /does not exist|schema cache|Could not find the table/i;

export async function readArtifacts(accountId: string): Promise<ClientIntelligenceArtifacts> {
  if (!accountId) return { ...EMPTY };

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return { ...EMPTY };
    const { data, error } = await client
      .from('account_intelligence')
      .select('visual_audit, competitors, updated_at')
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) {
      if (MISSING_TABLE.test(error.message)) {
        console.warn(
          '[intelligence/artifacts] account_intelligence is missing — примените миграцию 071',
        );
        return { ...EMPTY, available: false };
      }
      throw new Error(`account intelligence read failed: ${error.message}`);
    }
    if (!data) return { ...EMPTY };
    return normalizeArtifacts(data.visual_audit, data.competitors, data.updated_at);
  }

  const row = readFileStore().rows.find((item) => item.accountId === accountId);
  if (!row) return { ...EMPTY };
  return normalizeArtifacts(row.visualAudit, row.competitors, row.updatedAt);
}

export async function saveVisualAudit(
  accountId: string,
  audit: ClientVisualAudit | null,
): Promise<void> {
  const normalized = audit ? normalizeVisualAudit(audit) : null;
  await upsert(accountId, { visual_audit: normalized });
}

export async function saveCompetitors(
  accountId: string,
  competitors: ClientCompetitor[],
): Promise<ClientCompetitor[]> {
  const normalized = normalizeCompetitors(competitors);
  await upsert(accountId, { competitors: normalized });
  return normalized;
}

async function upsert(
  accountId: string,
  patch: { visual_audit?: ClientVisualAudit | null; competitors?: ClientCompetitor[] },
): Promise<void> {
  const updatedAt = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase не настроен');
    const { error } = await client.from('account_intelligence').upsert(
      {
        account_id: accountId,
        ...patch,
        updated_at: updatedAt,
      },
      { onConflict: 'account_id' },
    );
    if (error) {
      if (MISSING_TABLE.test(error.message)) {
        throw new Error('Артефакты недоступны: примените миграцию 071');
      }
      throw new Error(`account intelligence write failed: ${error.message}`);
    }
    return;
  }

  await mutateFileStore((store) => {
    const existing = store.rows.find((row) => row.accountId === accountId);
    if (existing) {
      if (patch.visual_audit !== undefined) existing.visualAudit = patch.visual_audit;
      if (patch.competitors !== undefined) existing.competitors = patch.competitors;
      existing.updatedAt = updatedAt;
      return;
    }
    store.rows.push({
      accountId,
      visualAudit: patch.visual_audit ?? null,
      competitors: patch.competitors ?? [],
      updatedAt,
    });
  });
}
