import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * В«Р—СЂРµРЅРёРµВ» РЎС‚РѕСЂРѕР¶Р° РјРёРіСЂР°С†РёР№: СЃСЂР°РІРЅРµРЅРёРµ Р»РѕРєР°Р»СЊРЅС‹С… SQL-С„Р°Р№Р»РѕРІ СЃ Р¶СѓСЂРЅР°Р»РѕРј
 * РїСЂРёРјРµРЅС‘РЅРЅС‹С… РІРµСЂСЃРёР№ РІ Supabase.
 *
 * Р—Р°С‡РµРј РѕС‚РґРµР»СЊРЅС‹Р№ РјРѕРґСѓР»СЊ, Р° РЅРµ Р·Р°РїСЂРѕСЃ РїСЂСЏРјРѕ РІ executive.ts РёР»Рё РІ СЂРѕСѓС‚Рµ:
 * СЃСЂР°РІРЅРµРЅРёРµ РЅСѓР¶РЅРѕ РґРІСѓРј РїРѕС‚СЂРµР±РёС‚РµР»СЏРј СЃСЂР°Р·Сѓ вЂ” Р°РіРµРЅС‚Сѓ (РѕС‚С‡С‘С‚ РІ Р°РґРјРёРЅРєРµ) Рё
 * Р±Р°РЅРЅРµСЂСѓ РЅР° РґР°С€Р±РѕСЂРґРµ (`GET /api/admin/migrations-status`). Р›РѕРіРёРєР° РІ РѕРґРЅРѕРј
 * РјРµСЃС‚Рµ, РїРѕСЌС‚РѕРјСѓ РѕР±Р° РІРёРґСЏС‚ РѕРґРёРЅ Рё С‚РѕС‚ Р¶Рµ РІРµСЂРґРёРєС‚.
 *
 * РћС‚РєСѓРґР° Р±РµСЂСѓС‚СЃСЏ В«РїСЂРёРјРµРЅС‘РЅРЅС‹РµВ» РІРµСЂСЃРёРё:
 *   вЂў RPC `public.applied_migration_versions()` (РјРёРіСЂР°С†РёСЏ 042) вЂ” Р¶СѓСЂРЅР°Р»
 *     `public.applied_migrations` РїР»СЋСЃ, РµСЃР»Рё СЃС…РµРјР° СЃСѓС‰РµСЃС‚РІСѓРµС‚,
 *     `supabase_migrations.schema_migrations` (РґР»СЏ Р±Р°Р· РїРѕРґ `supabase db push`);
 *   вЂў fallback вЂ” РїСЂСЏРјРѕРµ С‡С‚РµРЅРёРµ `supabase_migrations.schema_migrations`, РµСЃР»Рё
 *     PostgREST РµС‘ СЌРєСЃРїРѕСЂС‚РёСЂСѓРµС‚, Р° RPC РµС‰С‘ РЅРµ СЃРѕР·РґР°РЅР°.
 *
 * РџРѕС‡РµРјСѓ Р¶СѓСЂРЅР°Р» СЃРІРѕР№, Р° РЅРµ С‚РѕР»СЊРєРѕ `schema_migrations`: РјРёРіСЂР°С†РёРё СЌС‚РѕРіРѕ РїСЂРѕРµРєС‚Р°
 * РїСЂРёРјРµРЅСЏСЋС‚СЃСЏ РІСЂСѓС‡РЅСѓСЋ РІ SQL Editor, Рё Supabase РЅРµ РїРёС€РµС‚ Рѕ РЅРёС… СЃС‚СЂРѕРєРё РІ
 * `supabase_migrations`. РЎСЂР°РІРЅРµРЅРёРµ В«С„Р°Р№Р» РїСЂРѕС‚РёРІ РїСѓСЃС‚РѕР№ С‚Р°Р±Р»РёС†С‹В» РѕР±СЉСЏРІРёР»Рѕ Р±С‹
 * РѕС‚СЃСѓС‚СЃС‚РІСѓСЋС‰РёРјРё РІСЃРµ 42 РјРёРіСЂР°С†РёРё Рё РѕР±РµСЃС†РµРЅРёР»Рѕ РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёРµ. РџРѕСЌС‚РѕРјСѓ РєР°Р¶РґР°СЏ
 * РјРёРіСЂР°С†РёСЏ РЅР°С‡РёРЅР°СЏ СЃ 042 РѕСЃС‚Р°РІР»СЏРµС‚ Р·Р°РїРёСЃСЊ РІ `public.applied_migrations`
 * (convention РѕРїРёСЃР°РЅР° РІ 042_migration_guardian.sql), Р° 042 Р±СЌРєС„РёР»Р»РёС‚ Р¶СѓСЂРЅР°Р»
 * СѓР¶Рµ РїСЂРёРјРµРЅС‘РЅРЅС‹РјРё 000вЂ“041.
 *
 * Р‘РµР·РѕРїР°СЃРЅРѕСЃС‚СЊ: РёРјРµРЅР° С„Р°Р№Р»РѕРІ С‡РёС‚Р°СЋС‚СЃСЏ РёР· git-СЂРµРїРѕР·РёС‚РѕСЂРёСЏ (РґРѕРІРµСЂРµРЅРЅС‹Р№ РёСЃС‚РѕС‡РЅРёРє),
 * РІРµСЂСЃРёРё вЂ” РёР· Р±Р°Р·С‹ (С‚РѕР¶Рµ РґРѕРІРµСЂРµРЅРЅС‹Рµ). РћС‚С‡С‘С‚ СѓС…РѕРґРёС‚ РІ РїСЂРѕРјРїС‚ Рё РІ UI РєР°Рє РґР°РЅРЅС‹Рµ.
 * Р¤СѓРЅРєС†РёСЏ РЅРµ Р±СЂРѕСЃР°РµС‚ РЅР° СЃРµС‚РµРІС‹С… СЃР±РѕСЏС…: В«РїСЂРѕРІРµСЂРёС‚СЊ РЅРµ СѓРґР°Р»РѕСЃСЊВ» вЂ” С‡РµСЃС‚РЅС‹Р№,
 * РѕС‚РґРµР»СЊРЅС‹Р№ РѕС‚ В«РІСЃС‘ РїСЂРёРјРµРЅРµРЅРѕВ» РѕС‚РІРµС‚.
 */

/** РљР°С‚Р°Р»РѕРі СЃ РјРёРіСЂР°С†РёСЏРјРё; РѕС‚РЅРѕСЃРёС‚РµР»СЊРЅС‹Р№, РїРѕС‚РѕРјСѓ С‡С‚Рѕ cwd РїСЂРѕС†РµСЃСЃР° вЂ” РєРѕСЂРµРЅСЊ СЂРµРїРѕ. */
const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations');

/** РРјСЏ РјРёРіСЂР°С†РёРё: С‡РёСЃР»РѕРІРѕР№ РїСЂРµС„РёРєСЃ + `_` + РѕРїРёСЃР°РЅРёРµ + `.sql`. */
const MIGRATION_FILE = /^(\d+)_(.+)\.sql$/i;

/** RPC РёР· РјРёРіСЂР°С†РёРё 042. */
const APPLIED_RPC = 'applied_migration_versions';

/** Р›РѕРєР°Р»СЊРЅС‹Р№ С„Р°Р№Р» РјРёРіСЂР°С†РёРё. */
export interface LocalMigration {
  /** РќРѕСЂРјР°Р»РёР·РѕРІР°РЅРЅР°СЏ РІРµСЂСЃРёСЏ: `041` в†’ `041`, `0041` в†’ `41`. */
  version: string;
  /** РРјСЏ С„Р°Р№Р»Р° РєР°Рє РІ `supabase/migrations`, РЅР°РїСЂРёРјРµСЂ `041_agent_categories.sql`. */
  file: string;
}

/**
 * РџСЂРёРІРµСЃС‚Рё РІРµСЂСЃРёСЋ Рє СЃСЂР°РІРЅРёРјРѕРјСѓ РІРёРґСѓ.
 *
 * Р’РµРґСѓС‰РёРµ РЅСѓР»Рё вЂ” РµРґРёРЅСЃС‚РІРµРЅРЅРѕРµ РѕС‚Р»РёС‡РёРµ, РєРѕС‚РѕСЂРѕРµ РІСЃС‚СЂРµС‡Р°РµС‚СЃСЏ РЅР° РїСЂР°РєС‚РёРєРµ: С„Р°Р№Р»
 * РЅР°Р·С‹РІР°РµС‚СЃСЏ `041_...`, Р° РІ Р¶СѓСЂРЅР°Р» РјРѕР¶РЅРѕ Р·Р°РїРёСЃР°С‚СЊ Рё `041`, Рё `41`. РџСЂРµС„РёРєСЃ
 * Р±РµСЂС‘Рј С‚РѕР»СЊРєРѕ С‡РёСЃР»РѕРІРѕР№: Р·Р°РїРёСЃСЊ РІРёРґР° `041_agent_categories` С‚РѕР¶Рµ РґРѕР»Р¶РЅР°
 * СЃРѕРІРїР°СЃС‚СЊ СЃ С„Р°Р№Р»РѕРј.
 */
export function normalizeMigrationVersion(value: string): string {
  const match = /^0*(\d+)/.exec(value.trim());
  return match ? match[1] : value.trim();
}

/** Р›РѕРєР°Р»СЊРЅС‹Рµ РјРёРіСЂР°С†РёРё, РїРѕ РІРѕР·СЂР°СЃС‚Р°РЅРёСЋ РІРµСЂСЃРёРё. Р‘РёС‚С‹Р№ РєР°С‚Р°Р»РѕРі вЂ” РёСЃРєР»СЋС‡РµРЅРёРµ. */
export function readLocalMigrations(dir: string = MIGRATIONS_DIR): LocalMigration[] {
  return readdirSync(dir)
    .flatMap((file) => {
      const match = MIGRATION_FILE.exec(file);
      return match ? [{ version: normalizeMigrationVersion(match[1]), file }] : [];
    })
    .sort((a, b) => Number(a.version) - Number(b.version) || a.file.localeCompare(b.file));
}

/**
 * РњРёРіСЂР°С†РёРё РёР· Р»РѕРєР°Р»СЊРЅРѕРіРѕ РєР°С‚Р°Р»РѕРіР°, РєРѕС‚РѕСЂС‹С… РЅРµС‚ РІ Р¶СѓСЂРЅР°Р»Рµ РїСЂРёРјРµРЅС‘РЅРЅС‹С….
 *
 * `applied` вЂ” РІРµСЂСЃРёРё РІ Р»СЋР±РѕРј РІРёРґРµ (`041`, `41`, `041_agent_categories`): РєР°Р¶РґР°СЏ
 * РЅРѕСЂРјР°Р»РёР·СѓРµС‚СЃСЏ, РїРѕСЌС‚РѕРјСѓ С„РѕСЂРјР°С‚ Р·Р°РїРёСЃРё РІ Р¶СѓСЂРЅР°Р»Рµ РЅРµ РІР°Р¶РµРЅ.
 */
export function findMissingMigrations(
  local: LocalMigration[],
  applied: string[],
): LocalMigration[] {
  const known = new Set(applied.map(normalizeMigrationVersion));
  return local.filter((migration) => !known.has(migration.version));
}

/** Р’РµСЂРґРёРєС‚ РґР»СЏ UI Рё РґР»СЏ РїСЂРѕРјРїС‚Р°. `ok: false` вЂ” РїСЂРѕРІРµСЂРєР° РЅРµ СЃРѕСЃС‚РѕСЏР»Р°СЃСЊ. */
export interface MigrationStatus {
  ok: boolean;
  /** РРјРµРЅР° РѕС‚СЃСѓС‚СЃС‚РІСѓСЋС‰РёС… С„Р°Р№Р»РѕРІ; РїСѓСЃС‚Рѕ вЂ” РІСЃС‘ РїСЂРёРјРµРЅРµРЅРѕ. */
  missing: string[];
  localCount: number;
  appliedCount: number;
  /** РџСЂРёС‡РёРЅР°, РїРѕ РєРѕС‚РѕСЂРѕР№ РїСЂРѕРІРµСЂРєР° РЅРµ СЃРѕСЃС‚РѕСЏР»Р°СЃСЊ; null вЂ” РїСЂРѕРІРµСЂРєР° РїСЂРѕС€Р»Р°. */
  error: string | null;
}

interface AppliedVersionsResult {
  ok: boolean;
  versions: string[];
  error: string | null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  if (typeof error === 'string') return error.slice(0, 300);
  return 'РЅРµРёР·РІРµСЃС‚РЅР°СЏ РѕС€РёР±РєР°';
}

/** РЎС‚СЂРѕРєРё RPC/С‚Р°Р±Р»РёС†С‹ в†’ РїР»РѕСЃРєРёР№ СЃРїРёСЃРѕРє РІРµСЂСЃРёР№. */
function toVersions(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    if (typeof row === 'string') return [row];
    if (typeof row === 'object' && row !== null) {
      const version = (row as { version?: unknown }).version;
      if (typeof version === 'string') return [version];
    }
    return [];
  });
}

/**
 * Р’РµСЂСЃРёРё, Р·Р°РїРёСЃР°РЅРЅС‹Рµ РІ Р±Р°Р·Рµ.
 *
 * РџРѕСЂСЏРґРѕРє РїРѕРїС‹С‚РѕРє: RPC (С€С‚Р°С‚РЅС‹Р№ РїСѓС‚СЊ, РјРёРіСЂР°С†РёСЏ 042) в†’ РїСЂСЏРјР°СЏ СЃС…РµРјР°
 * `supabase_migrations` (Р±Р°Р·С‹, РјРёРіСЂРёСЂРѕРІР°РЅРЅС‹Рµ С‡РµСЂРµР· Supabase CLI). РћР±Рµ РІРµС‚РєРё
 * РјРѕРіСѓС‚ РѕС‚СЃСѓС‚СЃС‚РІРѕРІР°С‚СЊ РЅР° СЃС‚Р°СЂРѕРј РїСЂРѕРµРєС‚Рµ вЂ” С‚РѕРіРґР° СЌС‚Рѕ РѕС€РёР±РєР°, Р° РЅРµ В«РІСЃС‘ С‡РёСЃС‚РѕВ»:
 * РјРѕР»С‡Р°Р»РёРІРѕРµ В«вњ…В» РїСЂРё РЅРµРїСЂРѕРІРµСЂРµРЅРЅРѕР№ Р±Р°Р·Рµ Р±С‹Р»Рѕ Р±С‹ С…СѓРґС€РёРј РёР· РІРѕР·РјРѕР¶РЅС‹С… РѕС‚РІРµС‚РѕРІ.
 */
async function readAppliedVersions(): Promise<AppliedVersionsResult> {
  if (!(await isSupabaseReady())) {
    return {
      ok: false,
      versions: [],
      error: 'Supabase РЅРµ РЅР°СЃС‚СЂРѕРµРЅ РёР»Рё СЃС…РµРјР° РµС‰С‘ РЅРµ РіРѕС‚РѕРІР° вЂ” РїСЂРѕРІРµСЂРёС‚СЊ РјРёРіСЂР°С†РёРё РЅРµ РїРѕ С‡РµРјСѓ.',
    };
  }

  const client = serviceClient();
  if (!client) {
    return { ok: false, versions: [], error: 'Supabase client is not configured' };
  }

  let rpcError = '';
  try {
    const { data, error } = await client.rpc(APPLIED_RPC);
    if (!error) {
      const versions = Array.from(new Set(toVersions(data).map(normalizeMigrationVersion)));
      if (versions.length > 0) return { ok: true, versions, error: null };
      return {
        ok: false,
        versions: [],
        error: `Р–СѓСЂРЅР°Р» РїСЂРёРјРµРЅС‘РЅРЅС‹С… РјРёРіСЂР°С†РёР№ РїСѓСЃС‚ (${APPLIED_RPC}).`,
      };
    }
    rpcError = error.message;
  } catch (error) {
    rpcError = errorMessage(error);
  }

  try {
    const { data, error } = await client
      .schema('supabase_migrations')
      .from('schema_migrations')
      .select('version');
    if (!error) {
      const versions = Array.from(new Set(toVersions(data).map(normalizeMigrationVersion)));
      if (versions.length > 0) return { ok: true, versions, error: null };
    }
  } catch {
    // РЎС…РµРјР° РЅРµ СЌРєСЃРїРѕСЂС‚РёСЂРѕРІР°РЅР° вЂ” РЅРёР¶Рµ РІРµСЂРЅС‘Рј РѕС€РёР±РєСѓ СЃ РїРѕРґСЃРєР°Р·РєРѕР№ РїСЂРѕ 042.
  }

  return {
    ok: false,
    versions: [],
    error: `RPC ${APPLIED_RPC}() РЅРµРґРѕСЃС‚СѓРїРЅР°: ${rpcError || 'РЅРµС‚ РѕС‚РІРµС‚Р°'}. Р’С‹РїРѕР»РЅРёС‚Рµ supabase/migrations/042_migration_guardian.sql.`,
  };
}

/**
 * РЎСЂР°РІРЅРёС‚СЊ Р»РѕРєР°Р»СЊРЅС‹Рµ С„Р°Р№Р»С‹ СЃ Р¶СѓСЂРЅР°Р»РѕРј. РќРёРєРѕРіРґР° РЅРµ Р±СЂРѕСЃР°РµС‚: РѕС‚СЃСѓС‚СЃС‚РІСѓСЋС‰РёР№
 * РєР°С‚Р°Р»РѕРі Рё РЅРµРґРѕСЃС‚СѓРїРЅР°СЏ Р±Р°Р·Р° РІРѕР·РІСЂР°С‰Р°СЋС‚СЃСЏ РєР°Рє `ok: false` СЃ РїСЂРёС‡РёРЅРѕР№.
 */
export async function getMigrationStatus(): Promise<MigrationStatus> {
  let local: LocalMigration[];
  try {
    local = readLocalMigrations();
  } catch (error) {
    return {
      ok: false,
      missing: [],
      localCount: 0,
      appliedCount: 0,
      error: `РќРµ СѓРґР°Р»РѕСЃСЊ РїСЂРѕС‡РёС‚Р°С‚СЊ supabase/migrations: ${errorMessage(error)}`,
    };
  }

  if (local.length === 0) {
    return {
      ok: false,
      missing: [],
      localCount: 0,
      appliedCount: 0,
      error: 'РљР°С‚Р°Р»РѕРі supabase/migrations РїСѓСЃС‚ вЂ” СЃСЂР°РІРЅРёРІР°С‚СЊ РЅРµ СЃ С‡РµРј.',
    };
  }

  const applied = await readAppliedVersions();
  if (!applied.ok) {
    return {
      ok: false,
      missing: [],
      localCount: local.length,
      appliedCount: 0,
      error: applied.error,
    };
  }

  return {
    ok: true,
    missing: findMissingMigrations(local, applied.versions).map((migration) => migration.file),
    localCount: local.length,
    appliedCount: applied.versions.length,
    error: null,
  };
}

/**
 * РћС‚С‡С‘С‚ РІ С„РѕСЂРјР°С‚Рµ, РєРѕС‚РѕСЂС‹Р№ Р¶РґС‘С‚ Р°РіРµРЅС‚ Рё Р±Р°РЅРЅРµСЂ:
 *   В«вњ… All migrations applied.В» Р»РёР±Рѕ В«вќЊ MISSING MIGRATIONS:В» Рё СЃРїРёСЃРѕРє С„Р°Р№Р»РѕРІ.
 *
 * РўСЂРµС‚СЊРµ СЃРѕСЃС‚РѕСЏРЅРёРµ вЂ” С‡РµСЃС‚РЅРѕРµ В«РїСЂРѕРІРµСЂРёС‚СЊ РЅРµ СѓРґР°Р»РѕСЃСЊВ»: Р±РµР· РЅРµРіРѕ РЅРµРґРѕСЃС‚СѓРїРЅР°СЏ Р±Р°Р·Р°
 * РІС‹РіР»СЏРґРµР»Р° Р±С‹ РєР°Рє С‡РёСЃС‚Р°СЏ.
 */
export function formatMigrationReport(status: MigrationStatus): string {
  if (!status.ok) {
    return `вљ пёЏ РџСЂРѕРІРµСЂРєР° РјРёРіСЂР°С†РёР№ РЅРµ РІС‹РїРѕР»РЅРµРЅР°: ${status.error ?? 'РЅРµРёР·РІРµСЃС‚РЅР°СЏ РїСЂРёС‡РёРЅР°'}`;
  }
  if (status.missing.length === 0) return 'вњ… All migrations applied.';

  return ['вќЊ MISSING MIGRATIONS:', ...status.missing.map((file) => `- ${file}`)].join('\n');
}

/** Р“РѕС‚РѕРІС‹Р№ РѕС‚С‡С‘С‚ В«РЎС‚РѕСЂРѕР¶Р° РјРёРіСЂР°С†РёР№В» РѕРґРЅРѕР№ СЃС‚СЂРѕРєРѕР№. */
export async function checkMigrations(): Promise<string> {
  return formatMigrationReport(await getMigrationStatus());
}
