﻿import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

/**
 * «Зрение» Сторожа миграций: сравнение локальных SQL-файлов с журналом
 * применённых версий в Supabase.
 *
 * Зачем отдельный модуль, а не запрос прямо в executive.ts или в роуте:
 * сравнение нужно двум потребителям сразу — агенту (отчёт в админке) и
 * баннеру на дашборде (`GET /api/admin/migrations-status`). Логика в одном
 * месте, поэтому оба видят один и тот же вердикт.
 *
 * Откуда берутся «применённые» версии:
 *   • RPC `public.applied_migration_versions()` (миграция 042) — журнал
 *     `public.applied_migrations` плюс, если схема существует,
 *     `supabase_migrations.schema_migrations` (для баз под `supabase db push`);
 *   • fallback — прямое чтение `supabase_migrations.schema_migrations`, если
 *     PostgREST её экспортирует, а RPC ещё не создана.
 *
 * Почему журнал свой, а не только `schema_migrations`: миграции этого проекта
 * применяются вручную в SQL Editor, и Supabase не пишет о них строки в
 * `supabase_migrations`. Сравнение «файл против пустой таблицы» объявило бы
 * отсутствующими все 42 миграции и обесценило предупреждение. Поэтому каждая
 * миграция начиная с 042 оставляет запись в `public.applied_migrations`
 * (convention описана в 042_migration_guardian.sql), а 042 бэкфиллит журнал
 * уже применёнными 000–041.
 *
 * Безопасность: имена файлов читаются из git-репозитория (доверенный источник),
 * версии — из базы (тоже доверенные). Отчёт уходит в промпт и в UI как данные.
 * Функция не бросает на сетевых сбоях: «проверить не удалось» — честный,
 * отдельный от «всё применено» ответ.
 */

/** Каталог с миграциями; относительный, потому что cwd процесса — корень репо. */
const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations');

/** Имя миграции: числовой префикс + `_` + описание + `.sql`. */
const MIGRATION_FILE = /^(\d+)_(.+)\.sql$/i;

/** RPC из миграции 042. */
const APPLIED_RPC = 'applied_migration_versions';

/** Локальный файл миграции. */
export interface LocalMigration {
  /** Нормализованная версия: `041` → `041`, `0041` → `41`. */
  version: string;
  /** Имя файла как в `supabase/migrations`, например `041_agent_categories.sql`. */
  file: string;
}

/**
 * Привести версию к сравнимому виду.
 *
 * Ведущие нули — единственное отличие, которое встречается на практике: файл
 * называется `041_...`, а в журнал можно записать и `041`, и `41`. Префикс
 * берём только числовой: запись вида `041_agent_categories` тоже должна
 * совпасть с файлом.
 */
export function normalizeMigrationVersion(value: string): string {
  const match = /^0*(\d+)/.exec(value.trim());
  return match ? match[1] : value.trim();
}

/** Локальные миграции, по возрастанию версии. Битый каталог — исключение. */
export function readLocalMigrations(dir: string = MIGRATIONS_DIR): LocalMigration[] {
  return readdirSync(dir)
    .flatMap((file) => {
      const match = MIGRATION_FILE.exec(file);
      return match ? [{ version: normalizeMigrationVersion(match[1]), file }] : [];
    })
    .sort((a, b) => Number(a.version) - Number(b.version) || a.file.localeCompare(b.file));
}

/**
 * Миграции из локального каталога, которых нет в журнале применённых.
 *
 * `applied` — версии в любом виде (`041`, `41`, `041_agent_categories`): каждая
 * нормализуется, поэтому формат записи в журнале не важен.
 */
export function findMissingMigrations(
  local: LocalMigration[],
  applied: string[],
): LocalMigration[] {
  const known = new Set(applied.map(normalizeMigrationVersion));
  return local.filter((migration) => !known.has(migration.version));
}

/** Вердикт для UI и для промпта. `ok: false` — проверка не состоялась. */
export interface MigrationStatus {
  ok: boolean;
  /** Имена отсутствующих файлов; пусто — всё применено. */
  missing: string[];
  localCount: number;
  appliedCount: number;
  /** Причина, по которой проверка не состоялась; null — проверка прошла. */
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
  return 'неизвестная ошибка';
}

/** Строки RPC/таблицы → плоский список версий. */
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
 * Версии, записанные в базе.
 *
 * Порядок попыток: RPC (штатный путь, миграция 042) → прямая схема
 * `supabase_migrations` (базы, мигрированные через Supabase CLI). Обе ветки
 * могут отсутствовать на старом проекте — тогда это ошибка, а не «всё чисто»:
 * молчаливое «✅» при непроверенной базе было бы худшим из возможных ответов.
 */
async function readAppliedVersions(): Promise<AppliedVersionsResult> {
  if (!(await isSupabaseReady())) {
    return {
      ok: false,
      versions: [],
      error: 'Supabase не настроен или схема ещё не готова — проверить миграции не по чему.',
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
        error: `Журнал применённых миграций пуст (${APPLIED_RPC}).`,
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
    // Схема не экспортирована — ниже вернём ошибку с подсказкой про 042.
  }

  return {
    ok: false,
    versions: [],
    error: `RPC ${APPLIED_RPC}() недоступна: ${rpcError || 'нет ответа'}. Выполните supabase/migrations/042_migration_guardian.sql.`,
  };
}

/**
 * Сравнить локальные файлы с журналом. Никогда не бросает: отсутствующий
 * каталог и недоступная база возвращаются как `ok: false` с причиной.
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
      error: `Не удалось прочитать supabase/migrations: ${errorMessage(error)}`,
    };
  }

  if (local.length === 0) {
    return {
      ok: false,
      missing: [],
      localCount: 0,
      appliedCount: 0,
      error: 'Каталог supabase/migrations пуст — сравнивать не с чем.',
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
 * Отчёт в формате, который ждёт агент и баннер:
 *   «✅ All migrations applied.» либо «❌ MISSING MIGRATIONS:» и список файлов.
 *
 * Третье состояние — честное «проверить не удалось»: без него недоступная база
 * выглядела бы как чистая.
 */
export function formatMigrationReport(status: MigrationStatus): string {
  if (!status.ok) {
    return `⚠️ Проверка миграций не выполнена: ${status.error ?? 'неизвестная причина'}`;
  }
  if (status.missing.length === 0) return '✅ All migrations applied.';

  return ['❌ MISSING MIGRATIONS:', ...status.missing.map((file) => `- ${file}`)].join('\n');
}

/** Готовый отчёт «Сторожа миграций» одной строкой. */
export async function checkMigrations(): Promise<string> {
  return formatMigrationReport(await getMigrationStatus());
}
