import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { isWidgetId, type WidgetId } from '@/lib/chat-widgets';
import type { AdminFoundChat } from '@/lib/admin/types';

/**
 * Находки парсера: какие сайты уже используют чужой чат-виджет.
 *
 * Основное хранилище — Supabase (`parser_findings`), fallback — прежний
 * data/found-chats.json. Формат строки { url, widget } сохранён, поэтому
 * CLI-скрипты и аналитика видят одни и те же данные.
 */

const FILE_PATH =
  process.env.MONO_FOUND_CHATS_STORE || join(process.cwd(), 'data', 'found-chats.json');

interface SavedEntry {
  url: string;
  widget: WidgetId;
}

let seedPromise: Promise<void> | null = null;

function readFileEntries(): SavedEntry[] {
  if (!existsSync(FILE_PATH)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(FILE_PATH, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SavedEntry).url === 'string' &&
        isWidgetId((item as SavedEntry).widget),
    );
  } catch (error) {
    console.warn(
      '[parser-findings] file is not readable:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

async function writeFileEntries(entries: SavedEntry[]): Promise<void> {
  mkdirSync(dirname(FILE_PATH), { recursive: true });
  const tempPath = `${FILE_PATH}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
  await rename(tempPath, FILE_PATH);
}

async function seedFromFileOnce(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const client = serviceClient();
    if (!client) return;

    try {
      const { count, error } = await client
        .from('parser_findings')
        .select('id', { count: 'exact', head: true });
      if (error) throw new Error(error.message);
      if ((count ?? 0) > 0) return;

      const entries = readFileEntries();
      if (!entries.length) return;

      const { error: insertError } = await client
        .from('parser_findings')
        .upsert(entries, { onConflict: 'url,widget', ignoreDuplicates: true });
      if (insertError) throw new Error(insertError.message);

      console.info(`[parser-findings] seeded Supabase from file: ${entries.length}`);
    } catch (error) {
      console.warn(
        '[parser-findings] Supabase seed failed:',
        error instanceof Error ? error.message : error,
      );
      seedPromise = null;
    }
  })();

  return seedPromise;
}

export async function listParserFindings(): Promise<AdminFoundChat[]> {
  if (await isSupabaseReady()) {
    await seedFromFileOnce();
    const { data, error } = await serviceClientOrThrow()
      .from('parser_findings')
      .select('url, widget, found_at')
      .order('found_at', { ascending: false });

    if (error) throw new Error(`Не удалось прочитать находки парсера: ${error.message}`);
    return ((data || []) as { url: string; widget: string; found_at: string | null }[]).map((row) => ({
      url: row.url,
      widget: row.widget,
      foundAt: row.found_at || undefined,
    }));
  }

  return readFileEntries();
}

/**
 * Сохраняет новые пары url+widget. Возвращает число реально новых записей:
 * повторная проверка того же сайта не должна писать «+1» в отчёт.
 */
export async function saveParserFindings(entries: { url: string; widget: string }[]): Promise<number> {
  const valid: SavedEntry[] = entries.filter((entry): entry is SavedEntry => isWidgetId(entry.widget));

  if (await isSupabaseReady()) {
    await seedFromFileOnce();
    const client = serviceClientOrThrow();

    const { data: existing, error: readError } = await client
      .from('parser_findings')
      .select('url, widget');
    if (readError) throw new Error(readError.message);

    const seen = new Set(
      ((existing || []) as { url: string; widget: string }[]).map((row) => `${row.url}\u0000${row.widget}`),
    );
    const additions = valid.filter((entry) => !seen.has(`${entry.url}\u0000${entry.widget}`));
    if (!additions.length) return 0;

    const { error } = await client
      .from('parser_findings')
      .upsert(additions, { onConflict: 'url,widget', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return additions.length;
  }

  const existing = readFileEntries();
  const seen = new Set(existing.map((entry) => `${entry.url}\u0000${entry.widget}`));
  const additions = valid.filter((entry) => !seen.has(`${entry.url}\u0000${entry.widget}`));
  if (!additions.length) return 0;

  await writeFileEntries([...existing, ...additions]);
  return additions.length;
}

function serviceClientOrThrow() {
  const client = serviceClient();
  if (!client) throw new Error('Supabase не настроен');
  return client;
}
