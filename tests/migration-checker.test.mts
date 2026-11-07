// Сторож миграций: нормализация версий, сравнение с журналом и формат отчёта.
//
// Сеть и Supabase в тесте не нужны: сравнение — чистая функция, а ветка «база
// недоступна» — как раз то состояние, в котором тест и работает (переменные
// SUPABASE_* удалены). Отдельно проверяется стык с миграцией 042: бэкфилл
// журнала обязан перечислять все локальные файлы, иначе баннер объявит
// отсутствующими уже применённые миграции.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const {
  normalizeMigrationVersion,
  readLocalMigrations,
  findMissingMigrations,
  formatMigrationReport,
  getMigrationStatus,
  checkMigrations,
} = await import('../lib/agents/tools/migration-checker.ts');

try {
  // --- Нормализация ---------------------------------------------------------
  check('normalize strips zeros from 041', normalizeMigrationVersion('041') === '41');
  check('normalize drops leading zeros', normalizeMigrationVersion('0041') === '41');
  check('normalize zero-prefixed 000', normalizeMigrationVersion('000') === '0');
  check(
    'normalize accepts full file name',
    normalizeMigrationVersion('041_agent_categories') === '41',
  );
  check('normalize trims spaces', normalizeMigrationVersion(' 042 ') === '42');

  // --- Чтение каталога ------------------------------------------------------
  const dir = mkdtempSync(join(tmpdir(), 'mono-migrations-'));
  for (const name of [
    '002_second.sql',
    '041_agent_categories.sql',
    '000_legacy_tables.sql',
    'README.md',
    '041_notes.txt',
  ]) {
    writeFileSync(join(dir, name), '-- fixture\n', 'utf8');
  }

  const local = readLocalMigrations(dir);
  check('reads only sql migrations', local.length === 3, String(local.length));
  check(
    'sorts by version',
    local.map((migration) => migration.file).join(',') ===
      '000_legacy_tables.sql,002_second.sql,041_agent_categories.sql',
    local.map((migration) => migration.file).join(','),
  );
  check('keeps file name and prefix', local[2]?.file === '041_agent_categories.sql' && local[2]?.version === '41');

  // --- Сравнение ------------------------------------------------------------
  const allApplied = findMissingMigrations(local, ['000', '2', '041_agent_categories']);
  check('no missing when versions match in any format', allApplied.length === 0);

  const partial = findMissingMigrations(local, ['000', '2']);
  check(
    'reports only unapplied files',
    partial.length === 1 && partial[0].file === '041_agent_categories.sql',
    partial.map((migration) => migration.file).join(','),
  );

  check('empty journal reports every file', findMissingMigrations(local, []).length === 3);
  check(
    'unrelated applied versions do not hide files',
    findMissingMigrations(local, ['7', '8']).length === 3,
  );

  // --- Формат отчёта --------------------------------------------------------
  const okReport = formatMigrationReport({
    ok: true,
    missing: [],
    localCount: 42,
    appliedCount: 42,
    error: null,
  });
  check('report for clean state', okReport === '✅ All migrations applied.', okReport);

  const alertReport = formatMigrationReport({
    ok: true,
    missing: ['041_agent_categories.sql', '042_xyz.sql'],
    localCount: 42,
    appliedCount: 40,
    error: null,
  });
  check(
    'report lists missing files',
    alertReport === '❌ MISSING MIGRATIONS:\n- 041_agent_categories.sql\n- 042_xyz.sql',
    JSON.stringify(alertReport),
  );

  const unknownReport = formatMigrationReport({
    ok: false,
    missing: [],
    localCount: 42,
    appliedCount: 0,
    error: 'Supabase не настроен',
  });
  check('unavailable check is not a green state', unknownReport.startsWith('⚠️ Проверка миграций не выполнена'), unknownReport);

  // --- Реальный каталог репозитория -----------------------------------------
  const repoMigrations = readLocalMigrations();
  check('repo has at least 42 migrations', repoMigrations.length >= 42, String(repoMigrations.length));
  check(
    'repo includes the guardian migration',
    repoMigrations.some((migration) => migration.file === '042_migration_guardian.sql'),
  );

  // Один числовой префикс — ровно один файл. Две «090» ломают журнал
  // (`applied_migrations.version` — PK) и сторож, который сравнивает префиксы;
  // такая коллизия уже случалась с 058/059 и повторилась в 090/091.
  const repoVersions = repoMigrations.map((migration) => migration.version);
  const duplicateVersions = [
    ...new Set(repoVersions.filter((version, index) => repoVersions.indexOf(version) !== index)),
  ];
  check(
    'migration prefixes are unique',
    duplicateVersions.length === 0,
    duplicateVersions.join(','),
  );

  // Каждый файл из supabase/migrations должен быть в бэкфилле 042 — пропущенная
  // строка означала бы ложное «отсутствует» на проде.
  const ledger = readFileSync(
    join(process.cwd(), 'supabase', 'migrations', '042_migration_guardian.sql'),
    'utf8',
  );
  const notBackfilled = repoMigrations.filter((migration) => {
    if (migration.file === '042_migration_guardian.sql') return false;
    if (ledger.includes(`'${migration.file.replace(/\.sql$/, '')}'`)) return false;

    /*
     * Миграции 105+ регистрируются сами: каждый файл пишет свою строку в
     * `applied_migrations` после commit. Требовать их ещё и в бэкфилле 042
     * нельзя: 042 применяется раньше и пометил бы таблицы применёнными до
     * создания. Проверяем самозапись по версии.
     */
    const sql = readFileSync(
      join(process.cwd(), 'supabase', 'migrations', migration.file),
      'utf8',
    );
    const selfRegistered = new RegExp(
      `insert\\s+into\\s+public\\.applied_migrations[\\s\\S]{0,120}?'${migration.version}'`,
      'i',
    ).test(sql);
    return !selfRegistered;
  });
  check(
    'ledger backfills every existing migration',
    notBackfilled.length === 0,
    notBackfilled.map((migration) => migration.file).join(','),
  );

  // Маркетплейс: пять новых файлов должны существовать и быть в бэкфилле. Это
  // отдельная проверка, чтобы регресс «миграцию забыли» падал с понятным именем,
  // а не только общим списком notBackfilled.
  const marketplaceMigrations = [
    '079_marketplace_catalog',
    '080_marketplace_entitlements',
    '081_agent_run_attribution',
    '082_marketplace_billing',
    '083_marketplace_seed_ax',
  ];
  for (const name of marketplaceMigrations) {
    check(
      `marketplace migration exists: ${name}`,
      repoMigrations.some((migration) => migration.file === `${name}.sql`),
    );
    check(`marketplace migration is backfilled: ${name}`, ledger.includes(`'${name}'`));
  }

  // Без подстроки: 082 обязан удалять CHECK по точному имени. Если в файле
  // появится цикл `like '%plan%'`, это регресс — он сносит лишние ограничения.
  const billing = readFileSync(
    join(process.cwd(), 'supabase', 'migrations', '082_marketplace_billing.sql'),
    'utf8',
  );
  check(
    'billing migration does not drop constraints by substring',
    !/pg_get_constraintdef\s*\([^)]*\)\s+like\s+'%plan%'/i.test(billing),
  );
  check(
    'billing migration targets exact plan constraint names',
    billing.includes('alter table public.payments drop constraint if exists payments_plan_check') &&
      billing.includes('alter table public.payment_intents drop constraint if exists payment_intents_plan_check'),
  );

  // --- Без Supabase ---------------------------------------------------------
  const status = await getMigrationStatus();
  check('status without supabase is not ok', status.ok === false);
  check('status without supabase explains why', typeof status.error === 'string' && status.error.length > 0, String(status.error));
  check('status counts local files anyway', status.localCount >= 42, String(status.localCount));

  const report = await checkMigrations();
  check('checkMigrations never claims success offline', !report.includes('All migrations applied'), report);
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
