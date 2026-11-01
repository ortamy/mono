import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Tiny atomic JSON store shared by memory, playbook, outbox and reports.
 *
 * Writes go to a temp file and are renamed into place so a crashed cycle never
 * leaves a half-written memory file. Reads never throw on a missing file: the
 * caller decides whether absence means "start from defaults" or "dataset not
 * seeded yet".
 */

export function readJsonFile<T>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch (error) {
    console.warn(
      `[cs/store] ignoring corrupt ${file}:`,
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  }
}

export function writeJsonFile(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

export function writeTextFile(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, text, 'utf8');
  renameSync(temp, file);
}
