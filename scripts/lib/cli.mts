import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Общие мелочи CLI-скриптов аутрича: загрузка `.env.local` и разбор аргументов.
 *
 * Next читает `.env.local` сам, а отдельный tsx-процесс — нет. Тот же приём,
 * что в scripts/seed-demo.mts: без него скрипт молча уходит в файловый режим и
 * «теряет» черновики, которые админка на проде не увидит.
 */

export function loadEnvFile(file = join(process.cwd(), '.env.local')): void {
  if (!existsSync(file)) return;
  const content = readFileSync(file, 'utf8');

  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;

    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

/** `--name value`; `undefined`, если флага нет. */
export function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) return undefined;
  return value;
}

export function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(`--${name}`);
}

/** Числовой аргумент с потолком и значением по умолчанию. */
export function numberArg(argv: string[], name: string, fallback: number, max: number): number {
  const raw = argValue(argv, name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}
