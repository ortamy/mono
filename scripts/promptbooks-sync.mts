import { hasFlag, loadEnvFile } from './lib/cli.mts';

/**
 * Синхронизация документов репозитория в карточку промптбука «Контекст
 * репозитория mono.» и привязка к роли `lead-developer`.
 *
 *   npm run promptbooks:sync
 *
 * Что делает: читает ARCHITECTURE.md и HANDOFF.md из корня репозитория
 * (фиксированный allowlist `REPO_DOCS`), находит или создаёт карточку
 * контекста, прикладывает изменившиеся файлы и привязывает роль. Источник
 * правды — репозиторий, база хранит его проекцию: после правки документа
 * достаточно повторить команду, а не писать новую миграцию. Миграция 063
 * заводит только агента, задачу и саму карточку — канон в SQL не зашит.
 *
 * Почему `force: true`: в production `repo-sync` кэширует результат на 5 минут
 * (там документы меняются только вместе с деплоем). CLI запускают руками сразу
 * после правки, и закэшированный «unchanged» показывал бы вчерашнее состояние
 * как сегодняшнее.
 *
 * Почему динамический import: `.env.local` грузится до того, как сторы прочитают
 * переменные окружения на этапе модуля (`MONO_PROMPTBOOKS_STORE_DIR`,
 * `SUPABASE_URL`). Статический import выполнился бы раньше `loadEnvFile()` и
 * увёл бы запись в файловый стор вместо Supabase — тот же приём, что в
 * `scripts/outreach-seed.mts` и `scripts/seed-demo.mts`.
 *
 * Границы: скрипт пишет только в `promptbooks` / `promptbook_files` через
 * service_role; SQL не применяет и документы в репозитории не меняет. Ручные
 * правки именно этих двух файлов в админке будут перезаписаны следующей
 * синхронизацией; остальные файлы карточки не трогаются.
 *
 * Exit code 1, если документ не прочитан, база недоступна или запись не удалась:
 * молчаливый ноль после «синхронизировал» — худший сценарий для канона, по
 * которому пишется ТЗ.
 */

loadEnvFile();

const argv = process.argv.slice(2);

if (hasFlag(argv, 'help')) {
  console.log('Usage: npm run promptbooks:sync [-- --help]');
  console.log(
    'Синхронизирует ARCHITECTURE.md и HANDOFF.md в карточку «Контекст репозитория mono.» и привязывает роль lead-developer.',
  );
  process.exit(0);
}

// Импорты после loadEnvFile: см. «Почему динамический import» выше.
const { storageMode } = await import('../lib/store/supabase.ts');
const { syncRepoDocsToPromptbook } = await import('../lib/promptbooks/repo-sync.ts');

const mode = await storageMode();
console.log(`Хранилище: ${mode === 'supabase' ? 'Supabase' : 'файловый fallback (data/)'}`);

const result = await syncRepoDocsToPromptbook({ force: true });

if (result.skipped) {
  // Выключенный выключателем синк — не успех: CLI запускают, чтобы канон
  // обновился, и молчаливый exit 0 врал бы о результате.
  console.error(`Синхронизация не выполнялась: ${result.skipped}`);
  process.exit(1);
}
if (result.cardId) console.log(`Карточка контекста: ${result.cardId}`);

for (const file of result.files) {
  console.log(`  ${file.name}: ${file.action}, ${file.chars} симв., ${file.bytes} байт`);
}

if (result.error) console.error(`Ошибка: ${result.error}`);

if (!result.ok) {
  process.exitCode = 1;
} else {
  const changed = result.files.filter((file) => file.action !== 'unchanged').length;
  console.log(`Готово: файлов ${result.files.length}, изменено ${changed}.`);
}
