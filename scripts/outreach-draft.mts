import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { argValue, hasFlag, loadEnvFile, numberArg } from './lib/cli.mts';

/**
 * Пакет первых сообщений для аутрича.
 *
 *   npm run outreach:draft -- --limit 5            # создать 5 черновиков в очереди
 *   npm run outreach:draft -- --limit 5 --preview  # только тексты, без записи
 *   npm run outreach:draft -- --limit 5 --enrich   # сходить на сайты за фактами
 *
 * Без `--preview` требуется Supabase и применённая миграция 044: черновик — это
 * строка `action_queue`, которую админка читает с прода. `--preview` работает и
 * в файловом режиме и сохраняет markdown в `tmp-outreach/` для вычитки.
 *
 * Отправки нет: одобренный черновик уходит в Telegram администратора
 * (`TELEGRAM_CHAT_ID`) как «Ready to send to …», человек копирует текст.
 */

loadEnvFile();

const argv = process.argv.slice(2);
const limit = numberArg(argv, 'limit', 5, 25);
const step = numberArg(argv, 'step', 1, 5);
const enrich = hasFlag(argv, 'enrich');
const preview = hasFlag(argv, 'preview');
const local = hasFlag(argv, 'local');

// `--local` — читаем и пишем файловый стор, даже если в .env.local есть Supabase.
if (local) {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
}

const { storageMode } = await import('../lib/store/supabase.ts');
const { draftBatch } = await import('../lib/outreach/hunter.ts');
const { checkOutreachSchema } = await import('../lib/outreach/readiness.ts');

function writePreview(result: Awaited<ReturnType<typeof draftBatch>>): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = join(process.cwd(), 'tmp-outreach');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `preview-${stamp}.md`);

  const blocks = result.items.map((item, index) => {
    if (item.status === 'failed') {
      return `## ${index + 1}. ${item.companyName}\n\nОШИБКА: ${item.error ?? 'неизвестно'}\n`;
    }
    return `## ${index + 1}. ${item.companyName}\n\n${item.relayText ?? ''}\n`;
  });

  const content = [
    `# Outreach preview — ${new Date().toISOString()}`,
    '',
    `Всего: ${result.items.length}. Preview: ${result.preview}, ошибок: ${result.failed}.`,
    '',
    ...blocks,
  ].join('\n');

  writeFileSync(file, content, 'utf8');
  return file;
}

async function main(): Promise<void> {
  const mode = await storageMode();

  if (!preview && mode !== 'supabase') {
    console.error(
      'Черновики нужно писать в Supabase: админка на проде файловый стор не видит. ' +
        'Задайте SUPABASE_URL/SUPABASE_SERVICE_KEY или запустите с --preview.',
    );
    process.exitCode = 1;
    return;
  }

  if (!preview && mode === 'supabase') {
    const schema = await checkOutreachSchema({ needDedupe: true });
    if (!schema.ok) {
      console.error('Схема не готова:');
      for (const problem of schema.problems) console.error(`  ${problem}`);
      process.exitCode = 1;
      return;
    }
  }

  const result = await draftBatch({ limit, enrich, preview, step });

  console.log(
    `Outreach (${mode}${preview ? ', preview' : ''}): создано ${result.created}, уже было ${result.existing}, ` +
      `preview ${result.preview}, без контакта ${result.skipped}, ошибок ${result.failed}.`,
  );

  for (const item of result.items) {
    const head = `[${item.status}] ${item.companyName}`;
    const tail = item.draftId ? ` — draft ${item.draftId}` : item.provider ? ` — ${item.provider}` : '';
    console.log(`\n${head}${tail}`);
    if (item.error) console.log(`  ${item.error}`);
    if (item.relayText) console.log(`\n${item.relayText}`);
  }

  if (preview) {
    const file = writePreview(result);
    console.log(`\nPreview сохранён: ${file}`);
  } else if (result.created > 0 || result.existing > 0) {
    console.log(
      '\nОткройте /admin → «Очередь действий» и одобряйте по одному: ' +
        'сообщение придёт в Telegram, оттуда копируйте в клинику.',
    );
  }

  if (result.failed > 0 && result.created === 0 && result.preview === 0 && result.existing === 0) {
    process.exitCode = 1;
  }
}

await main();
