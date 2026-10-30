/**
 * CLI: заполнить админку демо-данными без терминала в UI.
 *
 *   npm run seed:demo
 *
 * Скрипт читает `.env.local`, если он есть (Next делает это сам, а отдельный
 * tsx-процесс — нет), и вызывает тот же `seedDemoData`, что и Dev-only кнопка.
 * Без Supabase данные лягут в файловый стор (data/agent-runs.json, data/leads.json),
 * поэтому демо работает и на чистой локальной машине.
 *
 * Значения переменных не печатаются: скрипт показывает только режим хранилища
 * и количество вставленных строк.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function loadEnvFile(file: string): void {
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

loadEnvFile(join(process.cwd(), '.env.local'));

// Импорт после загрузки env: DATA_DIR/LEADS_FILE читают переменные на уровне
// модуля, и до этой строки они были бы пустыми.
const { seedDemoData } = await import('../lib/agents/demo-seed.ts');
const { storageMode } = await import('../lib/store/supabase.ts');

try {
  const result = await seedDemoData();
  const mode = await storageMode();
  console.log(
    `Demo data (${mode}): +${result.agentRuns} agent_runs, +${result.leads} landing_leads.`,
  );
  if (result.agentRuns === 0 && result.leads === 0) {
    console.log('Demo rows already exist — nothing inserted.');
  }
} catch (error) {
  console.error('Demo seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
